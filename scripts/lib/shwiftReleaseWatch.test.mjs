import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { watchRelease } from '../watch-shwift-release.mjs';
import { DEFAULT_API_URL, isNewerRelease, publishMarker, reserveRelease, writeShwiftVersion } from './shwiftRelease.mjs';

const { Response } = globalThis;

function fixture(t, notes = `${publishMarker}\nCommitted notes`) {
  const repo = mkdtempSync(join(tmpdir(), 'shwift-watch-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'release/frost-desktop');
  git('commit', '-qm', 'previous', '--allow-empty');
  const previous = git('rev-parse', 'HEAD');
  mkdirSync(join(repo, 'packages/shared'), { recursive: true });
  mkdirSync(join(repo, 'docs/releases'), { recursive: true });
  writeShwiftVersion(repo, '1.0.1');
  writeFileSync(join(repo, 'package.json'), '{"version":"2.0.0"}');
  const file = join(repo, 'docs/releases/1.0.1.md');
  writeFileSync(file, notes);
  git('add', '.');
  git('commit', '-qm', 'release');
  writeFileSync(file, 'Uncommitted draft');
  const live = { commit: git('rev-parse', 'HEAD'), shwiftVersion: '1.0.1', version: '2.0.0' };
  writeFileSync(join(repo, 'published.json'), JSON.stringify({ commit: previous, versions: ['1.0.0'] }));
  const passwordFile = join(repo, 'test-only');
  writeFileSync(passwordFile, 'fixture');
  const posts = [];
  const server = { healthy: true, history: [], live, posts, repo };
  async function fetchImpl(url, init) {
    assert.equal(new URL(url).origin, DEFAULT_API_URL);
    assert.equal(init.redirect, 'error');
    if (url.endsWith('/health')) return Response.json({ status: server.healthy ? 'ok' : 'error' });
    if (url.endsWith('/info')) return Response.json(live);
    if (url.endsWith('/login')) return Response.json({ token: 'test' });
    if (init.method === 'GET') {
      server.onHistory?.();
      return Response.json(server.history);
    }
    posts.push(JSON.parse(init.body).content);
    return Response.json({ id: '123' });
  }
  server.run = now => watchRelease({ repo, stateDir: repo, fetchImpl, passwordFile, now });
  return server;
}

test('only stable production publishes committed notes, once even after history rolls over', async t => {
  const f = fixture(t);
  assert.match(await f.run(0), /observing/);
  assert.match(await f.run(1000), /observing/);
  assert.equal(await f.run(120000), 'published 1.0.1 123');
  assert.equal(await f.run(240000), 'already_published 1.0.1');
  assert.deepEqual(f.posts, ['РЕЛИЗ / Shwift v1.0.1 (ядро 2.0.0)\n\nCommitted notes']);
});

test('health failure resets observation; a rollback during login blocks publication', async t => {
  const f = fixture(t);
  await f.run(0);
  f.healthy = false;
  await assert.rejects(f.run(120000), /unhealthy/);
  f.healthy = true;
  assert.match(await f.run(240000), /observing/);
  f.onHistory = () => { f.live.shwiftVersion = '1.0.0'; };
  await assert.rejects(f.run(360000), /changed before publish/);
  assert.equal(f.posts.length, 0);
});

test('draft and template notes cannot be published', async t => {
  for (const notes of ['TODO', `${publishMarker}\nКак попробовать: …`]) {
    const f = fixture(t, notes);
    await assert.rejects(f.run(0), /not ready/);
    assert.equal(f.posts.length, 0);
  }
});

test('even a new commit cannot announce a lower version; CLI respects the baseline', async t => {
  const f = fixture(t);
  f.live.shwiftVersion = '0.9.9';
  assert.equal(await f.run(0), 'not_newer 0.9.9');
  assert.throws(() => reserveRelease('1.0.0', f.repo), /already recorded/);
  assert.equal(f.posts.length, 0);
  for (const [older, newer] of [['1.0.2', '1.0.10'], ['1.0.0-rc.2', '1.0.0-rc.10'], ['1.0.0-beta', '1.0.0']]) {
    assert.equal(isNewerRelease(newer, older), true);
    assert.equal(isNewerRelease(older, newer), false);
  }
  assert.equal(isNewerRelease('1.0.0+b', '1.0.0+a'), false);
});

test('manual attempt blocks concurrent POST, confirmed channel history reconciles it', async t => {
  const f = fixture(t);
  await f.run(0);
  reserveRelease('1.0.1', f.repo);
  await assert.rejects(f.run(120000), /Previous publish attempt/);
  f.history.push({ user: { username: 'shwik' }, content: 'РЕЛИЗ / Shwift v1.0.1' });
  await f.run(240000);
  assert.equal(await f.run(360000), 'already_published 1.0.1');
  assert.equal(f.posts.length, 0);
});
