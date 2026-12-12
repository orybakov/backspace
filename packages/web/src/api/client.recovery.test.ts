import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('same-instance recovery API', () => {
  it('uses the exact routes, with auth only on account operations and no redirects', async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    const client = createApiClient('', () => 'local-token');
    const identity = { username: 'owner', email: 'owner@example.test' };
    await client.recovery.status();
    await client.recovery.email();
    await client.recovery.bind({ currentPassword: 'local-password', email: identity.email });
    await client.recovery.verify({ code: 'a0b1c2d3e4f5' });
    await client.recovery.remove({ currentPassword: 'local-password' });
    await client.recovery.request(identity);
    await client.recovery.reset({ ...identity, code: 'a0b1c2d3e4f5', newPassword: 'new-password' });
    const post = (body: object, auth = true) => [expect.objectContaining({ method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer local-token' } : {}) }, body: JSON.stringify(body) })];
    expect(fetch.mock.calls).toEqual([
      ['/api/auth/recovery', expect.objectContaining({ method: 'GET', redirect: 'error', cache: 'no-store', headers: {} })],
      ['/api/auth/recovery/email', expect.objectContaining({ method: 'GET', redirect: 'error', cache: 'no-store', headers: { Authorization: 'Bearer local-token' } })],
      ['/api/auth/recovery/bind', ...post({ currentPassword: 'local-password', email: identity.email })],
      ['/api/auth/recovery/verify', ...post({ code: 'a0b1c2d3e4f5' })],
      ['/api/auth/recovery/remove', ...post({ currentPassword: 'local-password' })],
      ['/api/auth/recovery/request', ...post(identity, false)],
      ['/api/auth/recovery/reset', ...post({ ...identity, code: 'a0b1c2d3e4f5', newPassword: 'new-password' }, false)],
    ]);
  });

  it('blocks remote clients before sending anything', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { recovery } = createApiClient('https://remote.example', () => 'remote-token');
    await expect(recovery.bind({ currentPassword: 'local-password', email: 'owner@example.test' })).rejects.toThrow();
    await expect(recovery.status()).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not log the user out on a recovery password mismatch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Incorrect password' }, { status: 403 })));
    const onUnauthorized = vi.fn();
    const client = createApiClient('', () => 'local-token', onUnauthorized);
    await expect(client.recovery.remove({ currentPassword: 'wrong-password' })).rejects.toMatchObject({ status: 403 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
