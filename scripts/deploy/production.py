"""Shwift production release driver. A bare invocation is strictly read-only."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shlex
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
BRANCH = 'release/frost-desktop'
SOURCE_PATH = 'source/backspace-custom.tar.gz'
ARTIFACTS = ('index.html', 'sw.js', SOURCE_PATH)
SCHEMA = ('packages/server/drizzle/', 'packages/server/src/db/',
          'packages/server/drizzle.config.ts', 'docker-entrypoint.sh')


def run(*args, **kwargs):
    return subprocess.run(args, cwd=ROOT, check=True, **kwargs)


def output(*args, **kwargs):
    return run(*args, stdout=subprocess.PIPE, **kwargs).stdout.decode().strip()


def git(*args):
    return output('git', *args, timeout=40)


def target():
    commit = git('rev-parse', 'HEAD')
    return dict(commit=commit,
                version=json.loads(git('show', f'{commit}:package.json'))['version'],
                shwiftVersion=json.loads(git('show', f'{commit}:packages/shared/shwift-version.json'))['version'])


def check_release(commit):
    if git('branch', '--show-current') != BRANCH or git('status', '--porcelain'):
        raise RuntimeError(f'Require clean {BRANCH} checkout')
    if git('rev-parse', 'HEAD') != commit or not git('ls-remote', 'fork', f'refs/heads/{BRANCH}').startswith(commit + '\t'):
        raise RuntimeError('HEAD must match the published release branch')


def check_changes(previous, commit):
    git('merge-base', '--is-ancestor', previous, commit)
    paths = git('diff', '--name-only', '--no-renames', '-z', previous, commit).split('\0')
    if any(path.startswith(SCHEMA) for path in paths):
        raise RuntimeError('Database/entrypoint change: separate migration and rollback review required')


def smoke(container, release):
    created = output('docker', 'inspect', '--format={{.Created}}', container)
    run('docker', 'start', container, stdout=subprocess.DEVNULL, timeout=30)
    deadline = str(int(time.time()) + 90)
    with subprocess.Popen(['docker', 'events', '--since', created, '--until', deadline,
                           '--filter', f'container={container}', '--format', '{{.Action}}'],
                          stdout=subprocess.PIPE, text=True) as events:
        try:
            for action in events.stdout:
                if action.strip() == 'health_status: healthy':
                    break
                if action.strip() in ('die', 'health_status: unhealthy'):
                    raise RuntimeError('Isolated candidate exited or failed its health check')
            else:
                raise RuntimeError('Isolated candidate did not become healthy in 90s')
        finally:
            events.terminate()
    probe = '''(async () => {
      const get = path => fetch('http://127.0.0.1:3000' + path);
      if (!(await get('/shop')).ok || (await (await get('/api/health')).json()).status !== 'ok') process.exit(1);
      const {commit, version, shwiftVersion} = await (await get('/api/instance/info')).json();
      console.log(JSON.stringify({commit, version, shwiftVersion}));
    })()'''
    actual = output('docker', 'exec', container, 'node', '-e', probe, timeout=20)
    if json.loads(actual) != release:
        raise RuntimeError('Isolated candidate identity mismatch')
    print('SMOKE OK', actual, flush=True)


def build(commit, work):
    # The Docker context and the public source offer come from the same commit.
    context = work / 'context'
    context.mkdir()
    archive = context / 'source-offer.tar.gz'
    git('archive', '--format=tar.gz', '--prefix=backspace-custom/', '-o', str(archive), commit)
    run('tar', '-xzf', archive, '--strip-components=1', '-C', context)
    dockerfile = context / 'Dockerfile'
    with dockerfile.open('a') as out:
        out.write(f'''
ENV BACKSPACE_SOURCE_URL=https://voice.shwift.ru/{SOURCE_PATH}
LABEL org.opencontainers.image.revision="{commit}" org.opencontainers.image.licenses="AGPL-3.0-only"
COPY source-offer.tar.gz /app/packages/web/dist/{SOURCE_PATH}
''')
    run('docker', 'build', '--platform=linux/amd64', '--build-arg', f'BACKSPACE_COMMIT={commit}',
        '--iidfile', work / 'image-id', context, timeout=1800)
    image = (work / 'image-id').read_text().strip()
    if not re.fullmatch(r'sha256:[a-f0-9]{64}', image):
        raise RuntimeError('Missing immutable Docker image ID')
    # Never run the candidate against real data just to extract its assets.
    container = output('docker', 'create', '--network=none', '-e', 'TRUSTED_PROXY_HOPS=0',
                       '-e', 'JWT_SECRET', image, env={**os.environ, 'JWT_SECRET': secrets.token_hex(32)})
    try:
        hashes = {}
        for path in ARTIFACTS:
            dest = work / Path(path).name
            run('docker', 'cp', f'{container}:/app/packages/web/dist/{path}', dest)
            hashes[path] = hashlib.sha256(dest.read_bytes()).hexdigest()
        if hashes[SOURCE_PATH] != hashlib.sha256(archive.read_bytes()).hexdigest():
            raise RuntimeError('Source offer mismatch')
        smoke(container, target())
    finally:
        run('docker', 'rm', '-f', '-v', container, stdout=subprocess.DEVNULL)
    print('BUILD OK', image, hashes, flush=True)
    return dict(image=image, hashes=hashes)


def ssh_command():
    host = os.getenv('SHWIFT_PROD_SSH') or (Path.home() / '.config/shwift-deploy/host').read_text().strip()
    if not re.fullmatch(r'[\w.]+@[\w.-]+', host):
        raise RuntimeError('Expected SHWIFT_PROD_SSH=user@host')
    return ['ssh', '-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
            '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=20', host]


def remote(ssh, request):
    worker = Path(__file__).with_name('platform_release.py').read_bytes()
    command = shlex.join(['python3', '-B', '-', json.dumps(request)])
    response = json.loads(output(*ssh, command, input=worker, timeout=900))
    if request['action'] == 'inspect' and 'commit' not in response:
        raise RuntimeError(f"Production preflight failed: {response.get('reason', 'unexpected response')}")
    return response


def upload(ssh, image, work):
    # Save by ID, never by tag: load must not retag the running release.
    with tempfile.TemporaryFile(dir=work) as stream:
        run('docker', 'save', image, stdout=stream, timeout=300)
        stream.seek(0)
        run(*ssh, 'docker load -q', stdin=stream, timeout=600)


def switch(ssh, request):
    # While production is provisional, BSP-56 must not announce it. On lost
    # SSH or failed recovery keep the timer paused until the operator verifies.
    timer = ('systemctl', '--user')
    run(*timer, 'is-active', '--quiet', 'shwift-release.timer')
    run(*timer, 'stop', 'shwift-release.timer')
    try:
        if output(*timer, 'show', '-p', 'ActiveState', '--value', 'shwift-release.service') != 'inactive':
            raise RuntimeError('Publisher is still running; retry after it finishes')
    except Exception:
        run(*timer, 'start', 'shwift-release.timer')
        raise
    try:
        result = remote(ssh, request)
        print(json.dumps(result, indent=2))
        if result['status'] not in ('deployed', 'rolled_back', 'unchanged'):
            raise RuntimeError('Check production and the previous image before resuming the publisher')
    except BaseException:
        print('ATTENTION: shwift-release.timer paused; verify PROD before restarting it', file=sys.stderr)
        raise
    run(*timer, 'start', 'shwift-release.timer')
    if result['status'] != 'deployed':
        raise RuntimeError('Deployment failed; see result above')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--dry-run', action='store_true', help='inspect production only (default)')
    mode.add_argument('--build-only', action='store_true', help='build local HEAD, no platform connection')
    mode.add_argument('--apply', metavar='FROM..TO', help='use the exact pair printed by dry-run')
    args = parser.parse_args()
    release = target()
    commit = release['commit']
    if args.build_only:
        with tempfile.TemporaryDirectory() as work:
            build(commit, Path(work))
        return
    check_release(commit)
    ssh = ssh_command()
    current = remote(ssh, {'action': 'inspect'})
    previous = current['commit']
    print(f"PROD {current['shwiftVersion']} {previous} → {release['shwiftVersion']} {commit}")
    if previous == commit:
        print('Already deployed; no changes')
        return
    check_changes(previous, commit)
    pair = f'{previous[:12]}..{commit[:12]}'
    if not args.apply:
        print(f'DRY RUN: no changes. After approval: pnpm deploy:prod --apply {pair}')
        return
    if args.apply != pair:
        raise RuntimeError('Stale or incorrect deployment pair; rerun dry-run')
    with tempfile.TemporaryDirectory() as work:
        artifacts = build(commit, Path(work))
        check_release(commit)
        upload(ssh, artifacts['image'], Path(work))
    # Serialize timer control on the workstation as well as Compose on platform.
    lock_path = Path.home() / '.local/state/shwift-release/deploy.lock'
    with lock_path.open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        check_release(commit)
        switch(ssh, dict(action='apply', previous=current, release=release, **artifacts))


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        sys.exit(f'Deploy stopped: {error}')
