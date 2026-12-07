import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Room } from 'livekit-client';
import { useVoiceStore } from '../stores/voiceStore';
import { publishScreenShare } from './screenShare';

vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({ setInputVolume: vi.fn() }) },
}));
vi.mock('./streamHostLimits', () => ({
  getStreamHostLimits: () => ({
    minBitrateKbps: 500, maxBitrateKbps: 20_000,
    allowCustomBitrate: true, bitrateMatrixOverrides: null,
    allowedResolutions: [], allowedFramerates: [],
  }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}
function fixture() {
  function track(kind: 'audio' | 'video') {
    const result = {
      kind, id: kind,
      readyState: 'live' as MediaStreamTrackState,
      contentHint: '',
      stop: vi.fn(() => { result.readyState = 'ended'; }),
    };
    return result;
  }
  const video = track('video');
  const audio = track('audio');
  const stream = {
    getVideoTracks: () => [video],
    getAudioTracks: () => [audio],
    getTracks: () => [video, audio],
  } as unknown as MediaStream;
  const publish = vi.fn().mockResolvedValue({});
  const unpublish = vi.fn().mockResolvedValue(undefined);
  const room = { localParticipant: { publishTrack: publish, unpublishTrack: unpublish } } as unknown as Room;
  return { video, audio, stream, room, publish, unpublish };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  useVoiceStore.setState({
    ...useVoiceStore.getInitialState(),
    currentVoiceChannelId: 'channel-a',
    screenShareConfig: {
      height: 1080, fps: 30, mode: 'gaming', customBitrateKbps: null,
      shareAudio: true, codec: 'vp9',
    },
  });
});
afterEach(() => vi.restoreAllMocks());

describe('real screen-share publisher cancellation', () => {
  it('does not publish if voice intent is already stale', async () => {
    const f = fixture();
    const result = await publishScreenShare(f.room, f.stream, { shouldContinue: () => false });
    expect(result).toBe(false);
    expect(f.publish).not.toHaveBeenCalled();
    expect(f.video.stop).toHaveBeenCalledOnce();
    expect(f.audio.stop).toHaveBeenCalledOnce();
    expect(useVoiceStore.getState().isScreenSharing).toBe(false);
  });

  it('rolls back video if the user changes channels during video negotiation', async () => {
    const f = fixture();
    const negotiation = deferred<object>();
    f.publish.mockReturnValueOnce(negotiation.promise);
    const operation = publishScreenShare(f.room, f.stream,
      { shouldContinue: () => useVoiceStore.getState().currentVoiceChannelId === 'channel-a' });
    useVoiceStore.setState({ currentVoiceChannelId: 'channel-b' });
    negotiation.resolve({});
    expect(await operation).toBe(false);
    expect(f.publish).toHaveBeenCalledTimes(1);
    expect(f.unpublish).toHaveBeenCalledExactlyOnceWith(f.video, false);
    expect(useVoiceStore.getState().isScreenSharing).toBe(false);
  });

  it('does not restore sharing after native Stop during audio negotiation', async () => {
    const f = fixture();
    const negotiation = deferred<object>();
    f.publish.mockResolvedValueOnce({}).mockReturnValueOnce(negotiation.promise);
    const operation = publishScreenShare(f.room, f.stream);
    await vi.waitFor(() => expect(f.publish).toHaveBeenCalledTimes(2));
    f.video.readyState = 'ended';
    useVoiceStore.setState({ isScreenSharing: false });
    negotiation.resolve({});
    expect(await operation).toBe(false);
    expect(f.unpublish).toHaveBeenCalledWith(f.audio, false);
    expect(f.unpublish).toHaveBeenCalledWith(f.video, false);
    expect(f.audio.stop).toHaveBeenCalledOnce();
    expect(useVoiceStore.getState().isScreenSharing).toBe(false);
  });

  it('rolls back both tracks if the user leaves during audio negotiation', async () => {
    const f = fixture();
    const negotiation = deferred<object>();
    f.publish.mockResolvedValueOnce({}).mockReturnValueOnce(negotiation.promise);
    const operation = publishScreenShare(f.room, f.stream,
      { shouldContinue: () => useVoiceStore.getState().currentVoiceChannelId === 'channel-a' });
    await vi.waitFor(() => expect(f.publish).toHaveBeenCalledTimes(2));
    useVoiceStore.setState({ currentVoiceChannelId: null });
    negotiation.resolve({});
    expect(await operation).toBe(false);
    expect(f.unpublish).toHaveBeenCalledTimes(2);
    expect(f.video.stop).toHaveBeenCalledOnce();
    expect(f.audio.stop).toHaveBeenCalledOnce();
    expect(useVoiceStore.getState().isScreenSharing).toBe(false);
  });

  it('still removes video if rolling back audio throws', async () => {
    const f = fixture();
    const negotiation = deferred<object>();
    f.publish.mockResolvedValueOnce({}).mockReturnValueOnce(negotiation.promise);
    f.unpublish.mockRejectedValueOnce(new Error('audio unpublish failed'));
    const operation = publishScreenShare(f.room, f.stream);
    await vi.waitFor(() => expect(f.publish).toHaveBeenCalledTimes(2));
    f.video.readyState = 'ended';
    negotiation.resolve({});
    expect(await operation).toBe(false);
    expect(f.unpublish).toHaveBeenCalledWith(f.video, false);
    expect(f.video.stop).toHaveBeenCalledOnce();
    expect(f.audio.stop).toHaveBeenCalledOnce();
    expect(useVoiceStore.getState().isScreenSharing).toBe(false);
  });
});
