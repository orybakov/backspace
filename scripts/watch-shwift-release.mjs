import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { announceShwiftRelease, DEFAULT_API_URL, isNewerRelease, isValidSemver, publishMarker, reserveRelease } from './lib/shwiftRelease.mjs';

const sha = /^[a-f0-9]{40}$/;

// Only read committed blobs. Never run a script or read a draft from the checkout.
export function readDeployedRelease(repo, previous, commit, version) {
  if (!sha.test(previous) || !sha.test(commit) || !isValidSemver(version)) throw new Error('Invalid release identity');
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', timeout: 5000 });
  git('merge-base', '--is-ancestor', previous, commit);
  git('merge-base', '--is-ancestor', commit, 'refs/heads/release/frost-desktop');
  const blob = path => git('cat-file', 'blob', `${commit}:${path}`);
  if (JSON.parse(blob('packages/shared/shwift-version.json')).version !== version) {
    throw new Error('Production version does not match the deployed manifest');
  }
  const notesBody = blob(`docs/releases/${version}.md`);
  if (!notesBody.startsWith(`${publishMarker}\n`) || notesBody.includes('Как попробовать: …')) {
    throw new Error('Release notes are not ready for publication');
  }
  return { commit, notesBody, coreVersion: JSON.parse(blob('package.json')).version };
}

async function production(fetchImpl) {
  async function get(path) {
    const response = await fetchImpl(DEFAULT_API_URL + path, { redirect: 'error', cache: 'no-store' });
    if (!response.ok) throw new Error(`Production check ${path}: HTTP ${response.status}`);
    return response.json();
  }
  if ((await get('/api/health')).status !== 'ok') throw new Error('Production unhealthy');
  const info = await get('/api/instance/info');
  if (!sha.test(info.commit) || !isValidSemver(info.shwiftVersion) || !isValidSemver(info.version)) {
    throw new Error('Incomplete production release identity');
  }
  return info;
}

export async function watchRelease({ repo, stateDir, fetchImpl = fetch, passwordFile, now = Date.now() }) {
  // Fail closed on missing state: installing the timer requires a verified baseline.
  const path = join(stateDir, 'published.json');
  const state = JSON.parse(readFileSync(path, 'utf8'));
  if (!sha.test(state.commit) || !Array.isArray(state.versions) || !state.versions.length || !state.versions.every(isValidSemver)) {
    throw new Error('Invalid release baseline');
  }
  function save(next) {
    writeFileSync(`${path}.tmp`, JSON.stringify(next) + '\n', { mode: 0o600, flush: true });
    renameSync(`${path}.tmp`, path);
  }
  const stable = { commit: state.commit, versions: state.versions };
  try {
    const { commit, shwiftVersion: version, version: coreVersion } = await production(fetchImpl);
    if (state.versions.includes(version)) {
      if (state.candidate) save(stable);
      return `already_published ${version}`;
    }
    if (!state.versions.every(previous => isNewerRelease(version, previous))) {
      if (state.candidate) save(stable);
      return `not_newer ${version}`;
    }
    const deployedRelease = readDeployedRelease(repo, state.commit, commit, version);
    if (deployedRelease.coreVersion !== coreVersion) throw new Error('Core version mismatch');
    // Let a failed rollout or quick rollback settle before logging in.
    const age = now - state.since;
    if (state.candidate !== commit || !Number.isFinite(age) || age < 0 || age > 300_000) {
      save({ ...stable, candidate: commit, since: now });
      return `observing ${version}`;
    }
    if (age < 60_000) return `observing ${version}`;
    const result = await announceShwiftRelease({ version, deployedRelease, fetchImpl, passwordFile, dryRun: false,
      beforePublish: async () => {
        const live = await production(fetchImpl);
        if (live.commit !== commit || live.shwiftVersion !== version || live.version !== coreVersion) {
          throw new Error('Production changed before publish');
        }
        reserveRelease(version, stateDir);
      },
    });
    save({ commit, versions: [...state.versions, version] });
    return `${result.status} ${version} ${result.messageId ?? ''}`.trim();
  } catch (error) {
    if (state.candidate) save(stable);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const signal = globalThis.AbortSignal.timeout(45_000);
    console.log(await watchRelease({ repo: process.cwd(), stateDir: join(homedir(), '.local/state/shwift-release'),
      fetchImpl: (url, init) => fetch(url, { ...init, signal }),
    }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
