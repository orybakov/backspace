import { readFileSync } from 'node:fs';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', async () => ({
  schema: await import('../db/schema.js'),
  getDb: () => ({
    select: () => ({ from: () => ({ where: () => ({ get: () => undefined }) }) }),
  }),
  getRawDb: () => undefined,
}));
vi.mock('../utils/federationEpoch.js', () => ({ getInstanceId: () => 'test-instance' }));
vi.mock('../directory/state.js', () => ({ readDirectoryBrowseEnabled: () => false }));

async function getInstanceInfo() {
  const { instanceRoutes } = await import('./instance.js');
  const app = Fastify();
  try {
    await app.register(instanceRoutes);
    const response = await app.inject({ method: 'GET', url: '/api/instance/info' });
    expect(response.statusCode).toBe(200);
    return response.json();
  } finally {
    await app.close();
  }
}

describe('GET /api/instance/info Shwift version', () => {
  beforeEach(() => {
    vi.stubEnv('SHWIFT_VERSION', undefined);
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns the Shwift manifest version separately from the core version', async () => {
    const manifest = JSON.parse(readFileSync(new URL('../../../shared/shwift-version.json', import.meta.url), 'utf8'));

    expect(await getInstanceInfo()).toMatchObject({
      version: '1.12.0',
      shwiftVersion: manifest.version,
    });
  });

  it('uses a SemVer override without changing the core version', async () => {
    vi.stubEnv('SHWIFT_VERSION', '2.3.4-beta.1+build.7');

    expect(await getInstanceInfo()).toMatchObject({
      version: '1.12.0',
      shwiftVersion: '2.3.4-beta.1+build.7',
    });
  });

  it.each(['v2.3.4', '01.2.3', '1.2.3-01', '1.2.3+a..b'])('rejects startup config with invalid SemVer override %s', async (invalid) => {
    vi.stubEnv('SHWIFT_VERSION', invalid);

    await expect(import('../config.js')).rejects.toThrow(/SHWIFT_VERSION must be a SemVer string/);
  });
});
