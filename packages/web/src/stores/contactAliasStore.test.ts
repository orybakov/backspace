import { afterEach, describe, expect, it, vi } from 'vitest';
import { useContactAliasStore } from './contactAliasStore';
vi.mock('../stores/authStore', () => ({ useAuthStore: { getState: vi.fn() } }));
import { aliasName } from '../utils/contactAlias';

afterEach(() => { useContactAliasStore.getState().reset(); vi.unstubAllGlobals(); });

describe('private contact aliases', () => {
  it('loads, edits and removes without a PUT response body', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ aliases: { contact: 'Олег' } }))).mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    const store = useContactAliasStore.getState();
    await store.load('token');
    expect(aliasName(useContactAliasStore.getState().aliases, { id: 'contact' }, '', 'GENIUS')).toBe('GENIUS (Олег)');
    expect(aliasName(useContactAliasStore.getState().aliases, { id: 'contact' }, 'https://remote.example', 'GENIUS')).toBe('GENIUS');
    await store.save('contact', 'New');
    expect(useContactAliasStore.getState().aliases.contact).toBe('New');
    await store.save('contact', '');
    expect(useContactAliasStore.getState().aliases).toEqual({});
    expect(fetch.mock.calls[1]?.[0]).toBe('/api/users/me/contact-aliases/contact');
  });

  it('deduplicates initial load and preserves pending writes on same-token load', async () => {
    let resolveGet!: (response: Response) => void;
    let resolvePut!: (response: Response) => void;
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(r => { resolveGet = r; }))
      .mockImplementationOnce(() => new Promise<Response>(r => { resolvePut = r; }));
    vi.stubGlobal('fetch', fetch);
    const store = useContactAliasStore.getState();
    const initial = store.load('token');
    const repeated = store.load('token');
    expect(fetch).toHaveBeenCalledTimes(1);
    resolveGet(new Response(JSON.stringify({ aliases: {} })));
    await Promise.all([initial, repeated]);
    const write = store.save('contact', 'first');
    await store.load('token');
    expect(await store.save('contact', 'second')).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    resolvePut(new Response(null, { status: 204 }));
    expect(await write).toBe(true);
    expect(useContactAliasStore.getState().aliases).toEqual({ contact: 'first' });
  });

  it('does not apply an old PUT or release a new session write lock', async () => {
    let resolveOld!: (response: Response) => void;
    let resolveNew!: (response: Response) => void;
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ aliases: {} })))
      .mockImplementationOnce(() => new Promise<Response>(r => { resolveOld = r; }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ aliases: {} })))
      .mockImplementationOnce(() => new Promise<Response>(r => { resolveNew = r; }));
    vi.stubGlobal('fetch', fetch);
    const store = useContactAliasStore.getState();
    await store.load('old');
    const old = store.save('contact', 'old');
    await store.load('new');
    const current = store.save('contact', 'new');
    resolveOld(new Response(null, { status: 204 }));
    expect(await old).toBe(false);
    expect(useContactAliasStore.getState().aliases).toEqual({});
    expect(await store.save('contact', 'collision')).toBe(false);
    resolveNew(new Response(null, { status: 204 }));
    expect(await current).toBe(true);
    expect(useContactAliasStore.getState().aliases).toEqual({ contact: 'new' });
  });

  it('ignores old session GET after replacement', async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; })).mockResolvedValueOnce(new Response(JSON.stringify({ aliases: { other: 'new' } }))));
    const store = useContactAliasStore.getState();
    const old = store.load('old');
    await store.load('new');
    resolve(new Response(JSON.stringify({ aliases: { contact: 'old' } })));
    await old;
    expect(useContactAliasStore.getState().aliases).toEqual({ other: 'new' });
  });
});
