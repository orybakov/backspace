"""Self-contained worker sent over SSH. Only a summary leaves platform."""
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import signal
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen

import yaml


STACK = '/srv/docker/portainer/data/compose/80'
PUBLIC = 'https://voice.shwift.ru'
RUNNER = 'sha256:6a68f64cf32d98b09a11c208de78f59f17c0a6fff33c13f11acac853d6aad5ae'
VOLUME = 'backspace_backspace_data'
DB_PATH = '/app/data/backspace.db'
RUNNER_NAME = 'shwift-prod-switch'
SHA = re.compile('[a-f0-9]{40}')


class Stop(Exception):
    """Only fixed diagnostics, never include raw Compose, env, or Docker output."""


class UncertainSwitch(Stop):
    """No second mutation until the previous runner is confirmed finished."""


def require(condition, reason):
    if not condition:
        raise Stop(reason)


def docker(*args, data=None, timeout=30):
    try:
        return subprocess.run(['docker', *args], input=data, capture_output=True,
                              check=True, timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        raise UncertainSwitch('Docker command timed out') from None
    except subprocess.CalledProcessError:
        raise Stop(f'Docker {args[0]} failed') from None


def inspect(kind, name):
    return json.loads(docker(kind, 'inspect', name))[0]


def runner_idle():
    return not docker('ps', '-aq', '--filter', f'name=^/{RUNNER_NAME}$').strip()


def run_switch(*args, **kwargs):
    try:
        docker('run', '--name', RUNNER_NAME, *args, **kwargs)
    except Exception as error:
        # A terminated CLI is not evidence that the container has stopped.
        try:
            idle = runner_idle()
        except Exception:
            idle = False
        if not idle or isinstance(error, UncertainSwitch):
            raise UncertainSwitch('Check the deployment runner before retrying') from None
        raise


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_stack():
    raw = docker('cp', 'portainer:/data/compose/80/docker-compose.yml', '-')
    with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
        return archive.extractfile(archive.getmembers()[0]).read()


def update_stack(raw, previous, tag, commit):
    # Preserve comments, interpolation, quoting and every unrelated byte.
    doc = yaml.safe_load(raw)
    app = doc['services']['backspace']
    require(app['image'] == previous['tag'] and app['environment']['BACKSPACE_COMMIT'] == previous['commit'],
            'Stack does not match the live release')
    for old in (previous['tag'], previous['commit']):
        require(raw.count(old.encode()) == 1, 'Ambiguous stack reference')
    changed = raw.replace(previous['tag'].encode(), tag.encode()).replace(previous['commit'].encode(), commit.encode())
    app['image'] = tag
    app['environment']['BACKSPACE_COMMIT'] = commit
    require(yaml.safe_load(changed) == doc, 'Unexpected Compose changes')
    return changed


def install_stack(old, new):
    # Staged atomic rename with the existing mode/owner. No daemon socket here.
    script = '''set -eu
file=docker-compose.yml
tmp=$(mktemp .shwift.XXXXXX)
trap 'rm -f "$tmp"' EXIT
cp -p "$file" "$tmp"
cat > "$tmp"
test "$(sha256sum "$tmp" | cut -d' ' -f1)" = "$2"
test "$(sha256sum "$file" | cut -d' ' -f1)" = "$1"
mv "$tmp" "$file"'''
    run_switch('--rm', '-i', '--network=none', '--pull=never', '--mount',
           f'type=bind,src={STACK},dst=/c', '-w', '/c', '--entrypoint', 'sh', RUNNER,
           '-c', script, 'install', digest(old), digest(new), data=new)


def compose(candidate=None):
    validate = candidate is not None
    args = ['--rm', '--pull=never', '--network=none', '--mount',
            f'type=bind,src={STACK},dst=/c,readonly', '-w', '/c']
    if validate:
        args += ['-i']
    else:
        args += ['--mount', 'type=bind,src=/var/run/docker.sock,dst=/var/run/docker.sock']
    args += ['--entrypoint', 'docker', RUNNER, 'compose', '-p', 'backspace', '--env-file', '/c/stack.env']
    if validate:
        args += ['-f', '-', 'config', '--quiet']
    else:
        args += ['up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--wait', '--wait-timeout', '120', 'backspace']
    if validate:
        docker('run', *args, data=candidate, timeout=30)
    else:
        run_switch(*args, timeout=180)


def backup(directory, original):
    (directory / 'docker-compose.yml').write_bytes(original)
    require((directory / 'docker-compose.yml').read_bytes() == original, 'Compose backup failed')
    tmp = f'/tmp/{directory.name}.db'
    db = directory / 'snapshot.db'
    program = """const db = new (require('better-sqlite3'))(process.env.DB_PATH, {readonly:true});
db.backup(process.argv[1]).then(() => db.close()).catch(() => process.exit(1));"""
    try:
        docker('exec', '-w', '/app/packages/server', 'backspace', 'node', '-e', program, tmp, timeout=120)
        docker('cp', f'backspace:{tmp}', str(db), timeout=120)
    finally:
        docker('exec', 'backspace', 'rm', '-f', tmp)
    db.chmod(0o600)
    require(db.stat().st_size > 0, 'Empty SQLite snapshot')
    conn = sqlite3.connect(f'{db.as_uri()}?mode=ro&immutable=1', uri=True)
    try:
        require(conn.execute('PRAGMA integrity_check').fetchall() == [('ok',)], 'SQLite integrity check failed')
        require(conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='messages'").fetchone(),
                'Not a Shwift database')
    finally:
        conn.close()


def get(path):
    with urlopen(PUBLIC + path, timeout=12) as response:
        require(response.status == 200 and response.url == PUBLIC + path, 'Unexpected public response')
        return response.read()


def status():
    app = inspect('container', 'backspace')
    rtc = inspect('container', 'backspace-livekit')
    config = app['Config']
    env = dict(item.split('=', 1) for item in config['Env'] if '=' in item)
    require(env.get('DB_PATH') == DB_PATH, 'Unexpected database path')
    commit = env.get('BACKSPACE_COMMIT', '')
    tag = config['Image']
    require(SHA.fullmatch(commit) and tag.startswith('backspace-voice:custom-'), 'Unexpected application identity')
    require(config['Labels']['com.docker.compose.project'] == 'backspace' and
            config['Labels']['com.docker.compose.service'] == 'backspace', 'Wrong Compose project')
    require(any(m['Destination'] == '/app/data' and m.get('Name') == VOLUME for m in app['Mounts']), 'Wrong data volume')
    require(app['State']['Health']['Status'] == 'healthy' and rtc['State']['Running'], 'Container unhealthy')
    require(inspect('image', tag)['Id'] == app['Image'], 'Image tag drift')
    require(json.loads(get('/api/health'))['status'] == 'ok', 'Public health check failed')
    info = json.loads(get('/api/instance/info'))
    require(info['commit'] == commit, 'Public commit mismatch')
    raw = read_stack()
    identity = dict(commit=commit, tag=tag, image=app['Image'], stack=digest(raw),
                    version=info['version'], shwiftVersion=info['shwiftVersion'],
                    livekit=[rtc['Id'], rtc['State']['StartedAt']])
    update_stack(raw, identity, tag, commit)
    return identity


def verify(expected, hashes):
    require(status() == expected, 'Runtime, stack or LiveKit mismatch')
    html = get('/shop')
    for path, checksum in hashes.items():
        require(digest(get('/' + path)) == checksum, 'Public asset checksum mismatch')
    js = re.search(rb'src="(/assets/[^"\s]+\.js)"', html)
    script = get(js[1].decode()) if js else b''
    require(script and not script.lstrip().startswith(b'<'), 'Missing shop JS')


def activate(original, candidate, previous, expected, hashes):
    try:
        install_stack(original, candidate)
        compose()
        verify(expected, hashes)
        return 'deployed', None
    except UncertainSwitch:
        raise
    except Exception as error:
        # A failed command may still have completed its rename. Never overwrite
        # a third-party stack change or restore a DB containing newer messages.
        current = read_stack()
        if current == candidate:
            install_stack(candidate, original)
            compose()
        else:
            require(current == original, 'Stack changed concurrently')
        verify(previous, {})
        return 'rolled_back', str(error) if isinstance(error, Stop) else type(error).__name__


def deploy(request):
    previous, release = request['previous'], request['release']
    commit, image = release['commit'], request['image']
    require(SHA.fullmatch(commit) and re.fullmatch('sha256:[a-f0-9]{64}', image), 'Invalid release')
    require(status() == previous, 'Production changed while building')
    require(runner_idle(), 'Another switch is still in progress')
    original = read_stack()
    require(digest(original) == previous['stack'], 'Stack drift')
    tag = f'backspace-voice:custom-{commit[:12]}-{image[7:19]}'
    require(inspect('image', image)['Config']['Labels']['org.opencontainers.image.revision'] == commit,
            'Image revision does not match target')
    candidate = update_stack(original, previous, tag, commit)
    expected = dict(**release, tag=tag, image=image, livekit=previous['livekit'], stack=digest(candidate))
    compose(candidate)
    directory = Path(tempfile.mkdtemp(prefix=f'backspace-predeploy-{commit[:8]}-', dir=Path.home()))
    print(f'Backup: {directory}', file=sys.stderr, flush=True)
    backup(directory, original)
    docker('tag', previous['image'], f'backspace-voice:rollback-{directory.name}')
    docker('tag', image, tag)
    require(status() == previous, 'Production changed during backup')
    try:
        result, reason = activate(original, candidate, previous, expected, request['hashes'])
    except Exception as error:
        result, reason = 'recovery_required', type(error).__name__
    return dict(status=result, reason=reason, backup=str(directory), previous=previous['commit'], target=commit)


def main(request):
    if request['action'] == 'inspect':
        return status()
    require(request['action'] == 'apply', 'Unknown operation')
    signal.signal(signal.SIGHUP, signal.SIG_IGN)
    os.umask(0o077)
    with (Path.home() / '.shwift-production.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return deploy(request)


if __name__ == '__main__':
    try:
        response = main(json.loads(sys.argv[1]))
    except Exception as error:
        reason = str(error) if isinstance(error, Stop) else type(error).__name__
        response = dict(status='unchanged', reason=reason)
    print(json.dumps(response))
