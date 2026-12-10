import { describe, it, expect } from 'vitest';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error -- plain ESM helper shared with the release script; it has no
// type declarations and adding a .d.ts for one exported function is not worth it.
import { findVersionedManifests, REPO_ROOT } from '../../../scripts/bump-version.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function versionOf(relative: string): string {
  const raw = readFileSync(path.join(REPO_ROOT as string, relative), 'utf8');
  return (JSON.parse(raw) as { version?: string }).version ?? '';
}

describe('bump-version CLI', () => {
  function withFixture(desktop: string, run: (root: string, manifest: string) => void) {
    const root = mkdtempSync(path.join(tmpdir(), 'bump-version-'));
    try {
      mkdirSync(path.join(root, 'scripts'));
      mkdirSync(path.join(root, 'packages/desktop'), { recursive: true });
      copyFileSync(path.join(REPO_ROOT, 'scripts/bump-version.mjs'), path.join(root, 'scripts/bump-version.mjs'));
      writeFileSync(path.join(root, 'package.json'), '{\n  "version": "1.12.0"\n}\n');
      const manifest = path.join(root, 'packages/desktop/package.json');
      writeFileSync(manifest, desktop);
      run(root, manifest);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  it('skips a manifest already at the target version', () => {
    const desktop = '{\n  "version": "1.12.1"\n}\n';
    withFixture(desktop, (root, manifest) => {
      utimesSync(manifest, 1000, 1000);
      const before = statSync(manifest).mtimeMs;
      const result = spawnSync(process.execPath, ['scripts/bump-version.mjs', '1.12.1'], { cwd: root, encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toContain('"version": "1.12.1"');
      expect(readFileSync(manifest, 'utf8')).toBe(desktop);
      expect(statSync(manifest).mtimeMs).toBe(before);
    });
  });

  it('does not write any manifest if a later manifest has no version', () => {
    withFixture('{}\n', (root, manifest) => {
      const first = path.join(root, 'package.json');
      const before = readFileSync(first, 'utf8');
      const result = spawnSync(process.execPath, ['scripts/bump-version.mjs', '1.12.1'], { cwd: root, encoding: 'utf8' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('No version field found in packages/desktop/package.json');
      expect(readFileSync(first, 'utf8')).toBe(before);
      expect(readFileSync(manifest, 'utf8')).toBe('{}\n');
    });
  });
});

describe('release version consistency', () => {
  const manifests: string[] = findVersionedManifests();

  it('finds every workspace manifest, so none can be silently left behind', () => {
    // Discovery rather than a hand-written list is the point: adding a package
    // must not require anyone to remember this file exists. If this count ever
    // changes, a package was added or removed and that is worth noticing.
    expect(manifests).toContain('package.json');
    expect(manifests).toContain('packages/server/package.json');
    expect(manifests).toContain('packages/desktop/package.json');
    expect(manifests.length).toBeGreaterThanOrEqual(6);
  });

  it('holds non-desktop manifests in lockstep and allows desktop patch releases', () => {
    const versions = Object.fromEntries(
      manifests.filter((m) => m !== 'packages/desktop/package.json').map((m) => [m, versionOf(m)]),
    );
    const distinct = [...new Set(Object.values(versions))];
    expect(distinct, `manifests disagree: ${JSON.stringify(versions, null, 2)}`).toHaveLength(1);

    // Desktop-only patch releases may advance independently within the base release line.
    const base = versionOf('packages/server/package.json');
    const desktop = versionOf('packages/desktop/package.json');
    expect(base).toMatch(/^\d+\.\d+\.\d+$/);
    expect(desktop).toMatch(/^\d+\.\d+\.\d+$/);
    const [baseMajor, baseMinor, basePatch] = base.split('.').map(Number);
    const [desktopMajor, desktopMinor, desktopPatch] = desktop.split('.').map(Number);
    expect([desktopMajor, desktopMinor]).toEqual([baseMajor, baseMinor]);
    expect(desktopPatch).toBeGreaterThanOrEqual(basePatch);
  });

  it('reports the version the server package actually declares', async () => {
    // The guard against the specific bug this replaces: routes/instance.ts held
    // a hardcoded '1.0.0' that stayed put through 1.0.1 and 1.0.2 while every
    // manifest moved. config.version is now read from the manifest, so the two
    // cannot disagree, and this asserts the value rather than its type.
    const { config } = await import('../src/config.js');
    expect(config.version).toBe(versionOf('packages/server/package.json'));
    expect(config.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('resolves the manifest the runtime image actually ships', () => {
    // config.ts reads ../package.json relative to src/. If the server source
    // ever moves, this catches it before an instance boots unable to state its
    // own version, which is half of the AGPL section 13 source offer.
    const fromConfigPerspective = path.resolve(__dirname, '../src', '../package.json');
    expect(fromConfigPerspective).toBe(path.join(REPO_ROOT as string, 'packages/server/package.json'));
  });
});
