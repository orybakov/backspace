import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useScreenShareSetupStore } from '../../stores/screenShareSetupStore';
import { ScreenShareSetup } from './ScreenShareSetup';

const mocks = vi.hoisted(() => ({
  electron: false,
  room: {} as object | null,
  currentChannel: 'channel-a',
  capture: vi.fn(),
  publish: vi.fn(),
  stop: vi.fn(),
  broadcast: vi.fn(),
  remember: vi.fn(),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../platform/platform', () => ({
  getElectronAPI: () => null,
  isElectron: () => mocks.electron,
  isElectronMac: () => false,
}));
vi.mock('../../hooks/usePortalContainer', () => ({ usePortalContainer: () => document.body }));
vi.mock('../../hooks/useLiveKit', () => ({ getActiveRoom: () => mocks.room }));
vi.mock('../../utils/voice', () => ({ broadcastVoiceStatus: mocks.broadcast }));
vi.mock('../../stores/voiceStore', () => {
  const state = {
    get currentVoiceChannelId() { return mocks.currentChannel; },
    activeDmCall: null,
    callOrigin: null,
    federatedCallId: null,
    screenShareConfig: { shareAudio: false, height: 1080, fps: 30, mode: 'motion' },
    lastScreenShareSourceId: null,
    isScreenSharing: false,
    setLastScreenShareSourceId: mocks.remember,
  };
  return { useVoiceStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
    getState: () => state,
  }) };
});
vi.mock('../../utils/screenShare', () => ({
  stageScreenCapture: mocks.capture,
  publishScreenShare: mocks.publish,
  stopStagedCapture: mocks.stop,
  applyStagedCaptureConfig: vi.fn().mockResolvedValue(undefined),
  isScreenCaptureSupported: () => true,
  isCaptureCancellation: (error: Error) => error.name === 'NotAllowedError',
}));
vi.mock('./StreamQualityControls', () => ({
  StreamQualityControls: () => null,
  StreamSummary: () => null,
  StreamHostSubtitle: () => null,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function captureStream() {
  const track = new EventTarget();
  return { getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
}
function choose() {
  fireEvent.click(screen.getByText('voice:screenPicker.choose'));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.electron = false;
  mocks.room = {};
  mocks.currentChannel = 'channel-a';
  mocks.publish.mockResolvedValue(true);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  useScreenShareSetupStore.getState().open();
});
afterEach(() => {
  cleanup();
  useScreenShareSetupStore.getState().close();
  vi.restoreAllMocks();
});

describe('browser screen-share auto-start', () => {
  it('publishes immediately after the picker resolves, even while the document is hidden', async () => {
    const stream = captureStream();
    const pending = deferred<MediaStream>();
    mocks.capture.mockReturnValue(pending.promise);
    render(<ScreenShareSetup />);
    choose();
    expect(mocks.capture).toHaveBeenCalledTimes(1);
    expect(mocks.publish).not.toHaveBeenCalled();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { pending.resolve(stream); });
    expect(mocks.publish).toHaveBeenCalledExactlyOnceWith(mocks.room, stream, expect.objectContaining({ shouldContinue: expect.any(Function) }));
    expect(mocks.broadcast).toHaveBeenCalledTimes(1);
    expect(mocks.remember).toHaveBeenCalledWith(null);
    expect(useScreenShareSetupStore.getState().isOpen).toBe(false);
    expect(mocks.stop).not.toHaveBeenCalledWith(stream);
  });

  it('does not open the picker while voice is switching and no active room is exposed', () => {
    mocks.room = null;
    mocks.currentChannel = 'channel-b';
    render(<ScreenShareSetup />);
    choose();
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('voice:screenPicker.startFailed');
  });

  it('does not publish when the native picker is cancelled', async () => {
    mocks.capture.mockRejectedValue(new DOMException('cancelled', 'NotAllowedError'));
    render(<ScreenShareSetup />);
    choose();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('voice:screenPicker.cancelled'));
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('stops a late capture when setup was closed during the picker', async () => {
    const stream = captureStream();
    const pending = deferred<MediaStream>();
    mocks.capture.mockReturnValue(pending.promise);
    render(<ScreenShareSetup />);
    choose();
    fireEvent.click(screen.getByText('common:actions.cancel'));
    await act(async () => { pending.resolve(stream); });
    expect(mocks.stop).toHaveBeenCalledWith(stream);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('does not publish into a different room after the picker returns', async () => {
    const stream = captureStream();
    const pending = deferred<MediaStream>();
    mocks.capture.mockReturnValue(pending.promise);
    render(<ScreenShareSetup />);
    choose();
    mocks.room = {};
    await act(async () => { pending.resolve(stream); });
    expect(mocks.stop).toHaveBeenCalledWith(stream);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('releases all capture tracks when publication fails', async () => {
    const stream = captureStream();
    mocks.capture.mockResolvedValue(stream);
    mocks.publish.mockResolvedValue(false);
    render(<ScreenShareSetup />);
    choose();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('voice:screenPicker.startFailed'));
    expect(mocks.stop).toHaveBeenCalledWith(stream);
    expect(mocks.broadcast).not.toHaveBeenCalled();
    expect(useScreenShareSetupStore.getState().isOpen).toBe(true);
  });

  it('publishes only once while a slow publication is in flight', async () => {
    const stream = captureStream();
    const pending = deferred<boolean>();
    mocks.capture.mockResolvedValue(stream);
    mocks.publish.mockReturnValue(pending.promise);
    render(<ScreenShareSetup />);
    choose();
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText('voice:screenPicker.start'));
    expect(mocks.publish).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve(true); });
    expect(useScreenShareSetupStore.getState().isOpen).toBe(false);
  });

  it('rejects changed voice intent even while the old Room is still active', async () => {
    const stream = captureStream();
    const pending = deferred<MediaStream>();
    mocks.capture.mockReturnValue(pending.promise);
    render(<ScreenShareSetup />);
    choose();
    mocks.currentChannel = 'channel-b';
    await act(async () => { pending.resolve(stream); });
    expect(mocks.stop).toHaveBeenCalledWith(stream);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('keeps cancellation available while publication is in flight', async () => {
    mocks.electron = true;
    const stream = captureStream();
    const pending = deferred<boolean>();
    mocks.capture.mockResolvedValue(stream);
    mocks.publish.mockReturnValue(pending.promise);
    render(<ScreenShareSetup />);
    choose();
    await waitFor(() => expect((screen.getByText('voice:screenPicker.start') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByText('voice:screenPicker.start'));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1));
    const isCurrent = (mocks.publish.mock.calls[0][2] as { shouldContinue: () => boolean }).shouldContinue;
    expect(isCurrent()).toBe(true);
    fireEvent.click(screen.getByText('common:actions.cancel'));
    expect(isCurrent()).toBe(false);
    expect(useScreenShareSetupStore.getState().isOpen).toBe(false);
    expect(mocks.stop).toHaveBeenCalledWith(stream);
    await act(async () => { pending.resolve(false); });
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });

  it('keeps Electron preview and explicit Start unchanged', async () => {
    mocks.electron = true;
    const stream = captureStream();
    mocks.capture.mockResolvedValue(stream);
    render(<ScreenShareSetup />);
    choose();
    await waitFor(() => expect((screen.getByText('voice:screenPicker.start') as HTMLButtonElement).disabled).toBe(false));
    expect(mocks.publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('voice:screenPicker.start'));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledExactlyOnceWith(mocks.room, stream, expect.objectContaining({ shouldContinue: expect.any(Function) })));
  });
});
