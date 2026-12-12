import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_API_URL = 'https://voice.shwift.ru';
export const DEFAULT_UPDATES_CHANNEL_ID = '389488196193169408';
export const DEFAULT_PUBLISHER_USER = 'shwik';
export const MAX_RELEASE_POST_LENGTH = 4000;

const manifest = 'packages/shared/shwift-version.json';
const semver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function isValidSemver(value) {
  return typeof value === 'string' && semver.test(value);
}

// Compare SemVer precedence (build metadata has no ordering).
export function isNewerRelease(next, last) {
  const [, ...a] = semver.exec(checkedVersion(next));
  const [, ...b] = semver.exec(checkedVersion(last));
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return BigInt(a[i]) > BigInt(b[i]);
  }
  if (!a[3] || !b[3]) return !a[3] && !!b[3];
  const left = a[3].split('.');
  const right = b[3].split('.');
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    const numeric = /^\d+$/.test(left[i]);
    if (numeric !== /^\d+$/.test(right[i])) return !numeric;
    return numeric ? BigInt(left[i]) > BigInt(right[i]) : left[i] > right[i];
  }
  return left.length > right.length;
}

function checkedVersion(version) {
  if (!isValidSemver(version)) throw new Error('Expected a SemVer version (X.Y.Z)');
  return version;
}

/** Numeric bumps discard prerelease/build suffixes; an explicit version retains its suffix. */
export function bumpSemver(current, target) {
  const parts = checkedVersion(current).split(/[-+]/, 1)[0].split('.').map(BigInt);
  const index = ['major', 'minor', 'patch'].indexOf(target);
  if (index === -1) return checkedVersion(target);
  parts[index] += 1n;
  return parts.fill(0n, index + 1).join('.');
}

function readVersionFile(path) {
  return checkedVersion(JSON.parse(readFileSync(path, 'utf8')).version);
}

export function readShwiftVersion(rootDir) {
  return readVersionFile(join(rootDir, manifest));
}

export function writeShwiftVersion(rootDir, version) {
  writeFileSync(join(rootDir, manifest), `${JSON.stringify({ version: checkedVersion(version) }, null, 2)}\n`);
}

export function readCoreVersion(rootDir) {
  return readVersionFile(join(rootDir, 'package.json'));
}

export function readReleaseNotes(rootDir, version) {
  return readFileSync(join(rootDir, 'docs/releases', `${checkedVersion(version)}.md`), 'utf8');
}

export function releaseMarker(shwiftVersion) {
  return `РЕЛИЗ / Shwift v${checkedVersion(shwiftVersion)}`;
}

export const publishMarker = '<!-- shwik:publish -->';

export function buildReleasePost({ shwiftVersion, coreVersion, notesBody }) {
  if (typeof notesBody === 'string' && notesBody.startsWith(publishMarker)) notesBody = notesBody.slice(publishMarker.length);
  if (typeof notesBody !== 'string' || !notesBody.trim()) throw new Error('Release notes are empty');
  const post = `${releaseMarker(shwiftVersion)} (ядро ${checkedVersion(coreVersion)})\n\n${notesBody.trim()}`;
  if (post.length > MAX_RELEASE_POST_LENGTH) throw new Error(`Release post exceeds ${MAX_RELEASE_POST_LENGTH} characters`);
  return post;
}

export function hasReleaseAnnouncement(messages, shwiftVersion, publisherUsername) {
  // Require the release header on the first non-BOM line so teasers or mentions do not suppress publishing.
  const marker = releaseMarker(shwiftVersion).replace(/[.+]/g, '\\$&');
  const headerPattern = new RegExp(`^${marker}(?:\\s|$)`);
  return messages.some(({ content, user }) => {
    if (typeof content !== 'string') return false;
    if (publisherUsername && user?.username?.toLowerCase() !== publisherUsername.toLowerCase()) return false;
    const firstLine = content.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0]?.trim() ?? '';
    return headerPattern.test(firstLine);
  });
}

// Persist the intent before sending: even an interrupted POST might have succeeded.
// Both the manual CLI and the timer use the same per-version guard on this host.
export function reserveRelease(version, stateDir = join(homedir(), '.local/state/shwift-release')) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  try {
    const state = JSON.parse(readFileSync(join(stateDir, 'published.json'), 'utf8'));
    if (state.versions.includes(version)) throw new Error(`Release ${version} already recorded as published`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const receipt = join(stateDir, `${checkedVersion(version)}.attempt`);
  try {
    writeFileSync(receipt, new Date().toISOString(), { flag: 'wx', mode: 0o600, flush: true });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Previous publish attempt for ${version}: verify channel before retrying`);
  }
}

export async function announceShwiftRelease({ rootDir, version, apiUrl = DEFAULT_API_URL,
  channelId = DEFAULT_UPDATES_CHANNEL_ID, username = DEFAULT_PUBLISHER_USER, password,
  passwordFile, dryRun = true, deployedRelease, beforePublish,
  skipLiveCheck = false, fetchImpl = fetch }) {
  const shwiftVersion = version ?? readShwiftVersion(rootDir);
  const coreVersion = deployedRelease?.coreVersion ?? readCoreVersion(rootDir);
  const notesBody = deployedRelease?.notesBody ?? readReleaseNotes(rootDir, shwiftVersion);
  const post = buildReleasePost({ shwiftVersion, coreVersion, notesBody });
  const result = { shwiftVersion, channelId, post };
  if (dryRun) return { status: 'dry_run', ...result, coreVersion, apiUrl, username };
  if (skipLiveCheck) {
    throw new Error('Live instance version verification cannot be skipped when applying an announcement');
  }

  const endpoint = new URL(apiUrl);
  const localHttp = endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if ((!localHttp && endpoint.protocol !== 'https:') || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Use an HTTPS API URL (HTTP allowed on localhost) without credentials, query or fragment');
  }

  async function request(label, path, init) {
    // Neither reflected error bodies nor JSON parse errors are safe to print after login.
    const response = await fetchImpl(`${apiUrl.replace(/\/+$/, '')}${path}`, { ...init, redirect: 'error' })
      .catch(() => { throw new Error(`${label}: network error`); });
    if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`);
    try { return await response.json(); } catch { throw new Error(`${label}: invalid JSON`); }
  }

  const info = await request('Instance info', '/api/instance/info', { method: 'GET' });
  if (info?.shwiftVersion !== shwiftVersion) {
    throw new Error(`version_mismatch: expected ${shwiftVersion}, live ${info?.shwiftVersion ?? '(missing)'}`);
  }
  if (deployedRelease && (info.commit !== deployedRelease.commit || info.version !== coreVersion)) {
    throw new Error('Production changed during release verification');
  }
  if (!password && !passwordFile && endpoint.origin !== DEFAULT_API_URL) {
    throw new Error('Specify --password-file for a different API origin');
  }
  const credential = password || readFileSync(passwordFile ?? join(homedir(), '.config/shwift-develop/publisher-password'), 'utf8').replace(/\r?\n$/, '');
  if (!credential) throw new Error('Publisher password is empty');
  const json = { 'Content-Type': 'application/json' };
  const auth = await request('Login', '/api/auth/login', { method: 'POST', headers: json,
    body: JSON.stringify({ username, password: credential }) });
  if (typeof auth?.token !== 'string' || !auth.token) throw new Error('Login: missing token');
  const headers = { Authorization: `Bearer ${auth.token}` };
  const path = `/api/channels/${encodeURIComponent(channelId)}/messages`;
  const history = await request('Message history', `${path}?limit=50`, { method: 'GET', headers });
  const messages = Array.isArray(history) ? history : history?.messages;
  if (!Array.isArray(messages)) throw new Error('Invalid message history');
  if (hasReleaseAnnouncement(messages, shwiftVersion, username.trim())) return { status: 'already_published', ...result };
  await beforePublish?.(shwiftVersion);
  const message = await request('Publish', path, { method: 'POST', headers: { ...headers, ...json },
    body: JSON.stringify({ content: post }) });
  if (!message?.id) throw new Error('Publish: missing message ID; check the channel before retrying');
  return { status: 'published', ...result, messageId: message.id };
}
