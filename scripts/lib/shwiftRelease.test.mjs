import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { announceShwiftRelease, buildReleasePost, bumpSemver, hasReleaseAnnouncement, isValidSemver,
  MAX_RELEASE_POST_LENGTH, readShwiftVersion, releaseMarker, writeShwiftVersion } from './shwiftRelease.mjs';

const shwiftVersion = '0.2.0';
const coreVersion = '1.12.0';
const notes = { shwiftVersion, coreVersion, notesBody: '  Что нового?\n' };
const post = 'РЕЛИЗ / Shwift v0.2.0 (ядро 1.12.0)\n\nЧто нового?';
const message = { content: post, user: { username: 'ShWik' } };

test('SemVer validation and bumps', () => {
  for (const value of ['0.0.0', '1.2.3-beta.1+build.2']) assert.ok(isValidSemver(value));
  for (const value of [null, 1, 'v1.0.0', '1.2', '../1.2.3', '1.2.3+', '01.2.3', '1.2.3-01', '1.2.3+a..b']) {
    assert.ok(!isValidSemver(value), `Expected ${String(value)} to be rejected`);
  }
  for (const [target, expected] of [['patch', '1.2.4'], ['minor', '1.3.0'], ['major', '2.0.0'], ['0.1.0-rc+1', '0.1.0-rc+1']]) {
    assert.equal(bumpSemver('1.2.3-beta+99', target), expected);
  }
  assert.throws(() => bumpSemver('broken', '1.2.3'));
  assert.throws(() => bumpSemver('1.2.3', 'next'));
  assert.throws(() => bumpSemver('1.2.3', '01.2.3'));
  assert.throws(() => bumpSemver('1.2.3', '1.2.3-01'));
  assert.throws(() => bumpSemver('1.2.3', '1.2.3+a..b'));
});

test('readShwiftVersion rejects invalid SemVer manifest contents', (t) => {
  const { options } = fixture(t);
  writeFileSync(join(options.rootDir, 'packages/shared/shwift-version.json'), JSON.stringify({ version: '01.2.3' }));
  assert.throws(() => readShwiftVersion(options.rootDir), /SemVer/);
});

test('post formatting and exact length boundary', () => {
  assert.equal(buildReleasePost(notes), post);
  assert.throws(() => buildReleasePost({ ...notes, notesBody: '\n' }), /empty/);
  const body = 'a'.repeat(MAX_RELEASE_POST_LENGTH - post.indexOf('Что нового?'));
  assert.equal(buildReleasePost({ ...notes, notesBody: body }).length, MAX_RELEASE_POST_LENGTH);
  assert.throws(() => buildReleasePost({ ...notes, notesBody: `${body}!` }), /4000/);
});

test('release markers match a specific version header and publisher', () => {
  assert.equal(releaseMarker(shwiftVersion), 'РЕЛИЗ / Shwift v0.2.0');
  assert.ok(hasReleaseAnnouncement([message], shwiftVersion, 'shwik'));
  assert.ok(hasReleaseAnnouncement([{ content: post }], shwiftVersion, ''));
  assert.ok(!hasReleaseAnnouncement([message], shwiftVersion, 'another'));
  assert.ok(!hasReleaseAnnouncement([{ content: post.replace('0.2.0', '0.2.0-rc') }], shwiftVersion));
  assert.ok(!hasReleaseAnnouncement([{ content: 'Завтра выйдет РЕЛИЗ / Shwift v0.2.0', user: { username: 'shwik' } }], shwiftVersion, 'shwik'));
  assert.ok(!hasReleaseAnnouncement([{ content: 'Анонс\nРЕЛИЗ / Shwift v0.2.0 (ядро 1.12.0)', user: { username: 'shwik' } }], shwiftVersion, 'shwik'));
});

function fixture(t, replies = []) {
  const rootDir = mkdtempSync(join(tmpdir(), 'shwift-release-'));
  t.after(() => rmSync(rootDir, { recursive: true, force: true }));
  for (const dir of ['packages/shared', 'docs/releases']) mkdirSync(join(rootDir, dir), { recursive: true });
  writeShwiftVersion(rootDir, shwiftVersion);
  assert.equal(readShwiftVersion(rootDir), shwiftVersion);
  writeFileSync(join(rootDir, 'package.json'), JSON.stringify({ version: coreVersion }));
  writeFileSync(join(rootDir, `docs/releases/${shwiftVersion}.md`), notes.notesBody);
  const calls = [];
  const options = { rootDir, passwordFile: join(rootDir, 'absent'), fetchImpl: async (url, init) => {
    const [status, payload] = replies[calls.length];
    calls.push({ url, ...init });
    return { status, ok: status >= 200 && status < 300, json: async () => payload };
  } };
  return { calls, options };
}

test('dry_run needs neither credentials nor network', async (t) => {
  const { calls, options } = fixture(t);
  assert.deepEqual(await announceShwiftRelease(options), { status: 'dry_run', shwiftVersion, coreVersion,
    apiUrl: 'https://voice.shwift.ru', channelId: '389488196193169408', username: 'shwik', post });
  assert.equal(calls.length, 0);
});

test('version_mismatch stops before credentials and login', async (t) => {
  const { calls, options } = fixture(t, [[200, { shwiftVersion: '0.1.0' }]]);
  await assert.rejects(announceShwiftRelease({ ...options, dryRun: false }), /version_mismatch.*0\.2\.0.*0\.1\.0/);
  assert.deepEqual(calls.map(c => [c.method, new URL(c.url).pathname]), [['GET', '/api/instance/info']]);
});

test('a different origin cannot use the default password file', async (t) => {
  const { calls, options } = fixture(t, [[200, { shwiftVersion }]]);
  await assert.rejects(announceShwiftRelease({ ...options, dryRun: false, apiUrl: 'https://test.example', passwordFile: undefined }), /Specify --password-file/);
  assert.equal(calls.length, 1);
});

test('skipLiveCheck is rejected before reading credentials or calling network', async (t) => {
  const { calls, options } = fixture(t, [[200, { shwiftVersion }]]);
  await assert.rejects(announceShwiftRelease({ ...options, dryRun: false, skipLiveCheck: true }), /cannot be skipped/);
  assert.equal(calls.length, 0);
});

test('already_published does not send another message', async (t) => {
  const { calls, options } = fixture(t, [[200, { shwiftVersion }], [200, { token: 'fixture-token' }], [200, { messages: [message] }]]);
  const result = await announceShwiftRelease({ ...options, dryRun: false, password: 'fixture' });
  assert.equal(result.status, 'already_published');
  assert.equal(calls.length, 3);
});

test('published: live check, login, history, then a single attributed post', async (t) => {
  const { calls, options } = fixture(t, [[200, { shwiftVersion }], [200, { token: 'fixture-token' }], [200, []], [201, { id: 'm1' }]]);
  const apiUrl = 'https://instance.example';
  const passwordFile = join(options.rootDir, 'test-credential');
  writeFileSync(passwordFile, 'test-only\n');
  const result = await announceShwiftRelease({ ...options, dryRun: false, username: 'bot', channelId: '42', apiUrl, passwordFile });
  assert.deepEqual(result, { status: 'published', messageId: 'm1', shwiftVersion, channelId: '42', post });
  assert.deepEqual(calls.map(c => [c.method, c.url.slice(apiUrl.length)]), [
    ['GET', '/api/instance/info'], ['POST', '/api/auth/login'],
    ['GET', '/api/channels/42/messages?limit=50'], ['POST', '/api/channels/42/messages'],
  ]);
  assert.deepEqual(JSON.parse(calls[1].body), { username: 'bot', password: 'test-only' });
  for (const c of calls.slice(2)) assert.equal(c.headers.Authorization, 'Bearer fixture-token');
  assert.deepEqual(JSON.parse(calls[3].body), { content: post });
});

test('login error does not echo credential or token from the response', async (t) => {
  const { calls, options } = fixture(t, [[200, { shwiftVersion }], [401, { password: 'fixture-pass', token: 'fixture-token' }]]);
  await assert.rejects(announceShwiftRelease({ ...options, dryRun: false, password: 'fixture-pass' }),
    { message: 'Login: HTTP 401' });
  assert.equal(calls.length, 2);
});
