import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const resolveJoinSoundUrl = vi.hoisted(() => vi.fn<(id: string) => string>());
vi.mock('../utils/shopCatalog', () => ({ resolveJoinSoundUrl }));
vi.mock('@sapphi-red/web-noise-suppressor', () => ({
  RnnoiseWorkletNode: class {}, loadRnnoise: vi.fn(),
}));

import { AudioManager } from './AudioManager';

const ASSET_A = `/api/shop/assets/${'a'.repeat(64)}.ogg`;
const ASSET_B = `/api/shop/assets/${'b'.repeat(64)}.ogg`;
const DEFAULT = '/sounds/user_join.ogg';
const am = AudioManager.getInstance();
const state = am as unknown as {
  ctx: AudioContext | null;
  soundBuffers: Map<string, AudioBuffer>;
};
const fetchSound = vi.fn<typeof fetch>();
const decode = vi.fn<(bytes: ArrayBuffer) => Promise<AudioBuffer>>();
const buffer = (duration = 0.5) => ({ duration } as AudioBuffer);
const okResponse = () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as Response);
const fetchedUrls = () => fetchSound.mock.calls.map(([url]) => url);

beforeEach(() => {
  state.soundBuffers.clear();
  state.ctx = { state: 'running', decodeAudioData: decode } as unknown as AudioContext;
  decode.mockReset().mockImplementation(async () => buffer());
  fetchSound.mockReset().mockImplementation(async () => okResponse());
  resolveJoinSoundUrl.mockReset().mockReturnValue(ASSET_A);
  vi.stubGlobal('fetch', fetchSound);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  state.ctx = null;
  state.soundBuffers.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AudioManager dynamic join sounds', () => {
  it('retains ordinary builtin sound loading and caching', async () => {
    const first = await am.loadSound('call_ringing');
    expect(first).not.toBeNull();
    expect(await am.loadSound('call_ringing')).toBe(first);
    expect(fetchedUrls()).toEqual(['/sounds/call_ringing.ogg']);
    expect(resolveJoinSoundUrl).not.toHaveBeenCalled();
  });

  it('supports bundled join sounds and dynamic content-addressed sounds', async () => {
    resolveJoinSoundUrl.mockReturnValueOnce('/sounds/join_harp.ogg');
    expect(await am.loadSound('join_harp')).not.toBeNull();
    const custom = await am.loadSound('join_my-pack_42');
    expect(custom).not.toBeNull();
    expect(await am.loadSound('join_my-pack_42')).toBe(custom);
    expect(fetchedUrls()).toEqual(['/sounds/join_harp.ogg', ASSET_A]);
    expect(fetchSound).toHaveBeenCalledWith(ASSET_A, { redirect: 'error' });
    expect(resolveJoinSoundUrl.mock.calls).toEqual([['harp'], ['my-pack_42'], ['my-pack_42']]);
  });

  it('invalidates the effective cache entry when the same ID resolves to a different URL', async () => {
    const first = await am.loadSound('join_custom');
    resolveJoinSoundUrl.mockReturnValue(ASSET_B);
    const second = await am.loadSound('join_custom');
    expect(second).not.toBe(first);
    expect(await am.loadSound('join_custom')).toBe(second);
    resolveJoinSoundUrl.mockReturnValue(DEFAULT);
    expect(await am.loadSound('join_custom')).not.toBe(second);
    expect(fetchedUrls()).toEqual([ASSET_A, ASSET_B, DEFAULT]);
  });

  it('does not let an old in-flight asset overwrite the current URL cache', async () => {
    let finishOld!: (value: AudioBuffer) => void;
    let started!: () => void;
    const decodingOld = new Promise<void>(resolve => { started = resolve; });
    decode.mockImplementationOnce(() => { started(); return new Promise(resolve => { finishOld = resolve; }); });
    const old = am.loadSound('join_custom');
    await decodingOld;
    resolveJoinSoundUrl.mockReturnValue(ASSET_B);
    const current = await am.loadSound('join_custom');
    finishOld(buffer(1));
    expect(await old).not.toBe(current);
    expect(await am.loadSound('join_custom')).toBe(current);
    expect(fetchedUrls()).toEqual([ASSET_A, ASSET_B]);
  });

  it('accepts an HTTPS content-addressed CDN asset supplied by the local catalog', async () => {
    const cdnUrl = 'https://cdn.example' + ASSET_A;
    resolveJoinSoundUrl.mockReturnValue(cdnUrl);
    expect(await am.loadSound('join_custom')).not.toBeNull();
    expect(fetchSound).toHaveBeenCalledWith(cdnUrl, { redirect: 'error' });
  });

  it.each([
    'https://user:pass@cdn.example' + ASSET_A,
    'https://cdn.example:invalid' + ASSET_A,
    'https://cdn.example?foo=' + ASSET_A,
    'http://cdn.example' + ASSET_A,
    '//untrusted.example' + ASSET_A,
    'data:audio/ogg;base64,T2dnUw==',
    '/api/shop/assets/../secret.ogg',
    ASSET_A + '?extra=1',
    ASSET_A + '#extra',
    ASSET_A + '\n',
    ASSET_A.replace('.ogg', '.png'),
    '/sounds/join_custom.ogg',
    '/sounds/join_harp.ogg',
  ])('rejects an unapproved resolved URL %j', async (url) => {
    resolveJoinSoundUrl.mockReturnValue(url);
    expect(await am.loadSound('join_custom')).not.toBeNull();
    expect(fetchedUrls()).toEqual([DEFAULT]);
  });

  it('never resolves malformed cosmetic IDs', async () => {
    expect(await am.loadSound('join_../secret')).not.toBeNull();
    expect(resolveJoinSoundUrl).not.toHaveBeenCalled();
    expect(fetchedUrls()).toEqual([DEFAULT]);
  });

  it('falls back when resolution fails', async () => {
    resolveJoinSoundUrl.mockImplementation(() => { throw new Error('catalog unavailable'); });
    expect(await am.loadSound('join_custom')).not.toBeNull();
    expect(fetchedUrls()).toEqual([DEFAULT]);
  });

  it('shares the default fallback buffer and retries a missing dynamic asset', async () => {
    fetchSound.mockResolvedValueOnce({ ok: false, status: 404 } as Response);
    const fallback = await am.loadSound('join_custom');
    expect(fallback).not.toBeNull();
    expect(await am.loadSound('user_join')).toBe(fallback);
    const recovered = await am.loadSound('join_custom');
    expect(recovered).not.toBeNull();
    expect(recovered).not.toBe(fallback);
    expect(await am.loadSound('join_custom')).toBe(recovered);
    expect(fetchedUrls()).toEqual([ASSET_A, DEFAULT, ASSET_A]);
  });

  it('falls back to the default on an explicit HTTPS join sound URL returning 404', async () => {
    const cdnUrl = 'https://cdn.example' + ASSET_A;
    fetchSound.mockResolvedValueOnce({ ok: false, status: 404 } as Response);
    expect(await am.loadSound('join_custom', cdnUrl)).not.toBeNull();
    expect(fetchedUrls()).toEqual([cdnUrl, DEFAULT]);
  });

  it('falls back on decode failure and returns null if even the fallback fails', async () => {
    decode.mockRejectedValueOnce(new Error('invalid audio'));
    expect(await am.loadSound('join_custom')).not.toBeNull();
    expect(fetchedUrls()).toEqual([ASSET_A, DEFAULT]);
    state.soundBuffers.clear();
    fetchSound.mockRejectedValue(new Error('offline'));
    expect(await am.playSound('join_custom')).toBeNull();
    expect(fetchedUrls()).toEqual([ASSET_A, DEFAULT, ASSET_A, DEFAULT]);
  });

  it('does not reject join playback when the audio context cannot resume', async () => {
    vi.spyOn(am, 'resumeContext').mockRejectedValue(new Error('audio unavailable'));
    expect(await am.playSound('join_custom')).toBeNull();
    expect(fetchSound).not.toHaveBeenCalled();
  });
});
