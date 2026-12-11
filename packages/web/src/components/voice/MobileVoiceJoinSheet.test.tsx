import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import i18n from '../../i18n';
import { useVoiceStore } from '../../stores/voiceStore';
import { IncomingCallModal } from './IncomingCallModal';
import { MobileVoiceJoinSheet } from './MobileVoiceJoinSheet';

vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn() }));
vi.mock('../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useVoiceStore.setState({ currentVoiceChannelId: null, cameraDeviceId: null, incomingCall: null });
});

function renderSheet() {
  const onJoin = vi.fn();
  const onClose = vi.fn();
  const { container } = render(
    <MobileVoiceJoinSheet channelId="voice-1" channelName="General" spaceId="space-1" onJoin={onJoin} onClose={onClose} />,
  );
  return { container, onJoin, onClose };
}

describe('MobileVoiceJoinSheet', () => {
  it('portals the scrollable sheet and keeps the primary action shrinkable', () => {
    const { container, onClose } = renderSheet();
    const heading = screen.getByRole('heading', { name: 'General' });
    const join = screen.getByRole('button', { name: i18n.t('voice:joinSheet.join') });
    const sheet = heading.closest('.glass-bubble');
    const dialog = screen.getByRole('dialog', { name: 'General' });

    expect(container).not.toContainElement(dialog);
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', heading.id);
    expect(sheet).toHaveClass('max-h-[calc(90*var(--app-dvh))]', 'overflow-y-auto');
    expect(join).toHaveClass('flex-1', 'min-w-0', 'truncate');
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common:actions.close') }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('passes pre-muted state through the localized switch action', () => {
    useVoiceStore.setState({ currentVoiceChannelId: 'voice-2' });
    const { onJoin } = renderSheet();
    const mute = screen.getByRole('button', { name: i18n.t('voice:joinSheet.muteMicrophone'), pressed: false });
    fireEvent.click(mute);
    expect(mute).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: i18n.t('voice:joinSheet.switchChannel') }));
    expect(onJoin).toHaveBeenCalledWith('voice-1', true);
  });

  it('keeps focus in the sheet and restores it to the opener on Escape', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Open sheet</button>
          <button type="button">Background action</button>
          {open && (
            <MobileVoiceJoinSheet channelId="voice-1" channelName="General" spaceId="space-1" onJoin={vi.fn()} onClose={() => setOpen(false)} />
          )}
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open sheet' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'General' });
    const close = screen.getByRole('button', { name: i18n.t('common:actions.close') });
    const preview = screen.getByRole('button', { name: i18n.t('voice:joinSheet.enablePreview') });
    expect(dialog).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
    await user.tab();
    expect(preview).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
    screen.getByRole('button', { name: 'Background action' }).focus();
    expect(dialog).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('includes the camera popup in the dialog and dismisses it before the sheet', async () => {
    const user = userEvent.setup();
    const devices = Object.assign(new EventTarget(), {
      enumerateDevices: vi.fn().mockResolvedValue([
        { kind: 'videoinput', deviceId: 'front', label: 'Front camera' },
        { kind: 'videoinput', deviceId: 'rear', label: 'Rear camera' },
      ]),
    });
    vi.stubGlobal('navigator', {
      mediaDevices: devices,
      permissions: { query: vi.fn().mockResolvedValue(Object.assign(new EventTarget(), { state: 'granted' })) },
    });
    const { onClose } = renderSheet();
    const dialog = screen.getByRole('dialog');
    const cameraLabel = i18n.t('voice:camera.select');
    const trigger = await within(dialog).findByRole('button', { name: `${cameraLabel}: ${i18n.t('voice:camera.auto')}` });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    const popup = within(dialog).getByRole('group', { name: cameraLabel });
    expect(popup.closest('.glass-bubble')).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', popup.id);
    expect(within(popup).getByRole('button', { pressed: true })).toHaveFocus();
    await user.tab();
    expect(within(popup).getByRole('button', { name: 'Front camera' })).toHaveFocus();
    await user.tab();
    expect(within(popup).getByRole('button', { name: 'Rear camera' })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole('button', { name: i18n.t('voice:joinSheet.muteMicrophone') })).toHaveFocus();
    await user.tab({ shift: true });
    expect(within(popup).getByRole('button', { name: 'Rear camera' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(popup).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();

    await user.keyboard('{Enter}');
    await user.tab();
    await user.keyboard('{Enter}');
    expect(within(dialog).queryByRole('group', { name: cameraLabel })).not.toBeInTheDocument();
    expect(trigger).toHaveAccessibleName(`${cameraLabel}: Front camera`);
    expect(trigger).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('yields keyboard focus to IncomingCallModal when a call arrives over the sheet', async () => {
    const user = userEvent.setup();
    render(
      <>
        <MobileVoiceJoinSheet channelId="voice-1" channelName="General" spaceId="space-1" onJoin={vi.fn()} onClose={vi.fn()} />
        <IncomingCallModal />
      </>,
    );
    const sheetDialog = screen.getByRole('dialog', { name: 'General' }) as HTMLDivElement & { inert: boolean };
    const join = screen.getByRole('button', { name: i18n.t('voice:joinSheet.join') });
    // Simulate native browser `inert` blocking `.focus()` while the sheet is inert.
    const nativeJoinFocus = join.focus.bind(join);
    vi.spyOn(join, 'focus').mockImplementation((options) => {
      if (sheetDialog.inert) return;
      nativeJoinFocus(options);
    });
    join.focus();
    expect(join).toHaveFocus();

    act(() => {
      useVoiceStore.setState({
        incomingCall: { dmChannelId: 'dm-1', federatedCallId: null, callOrigin: null, callerId: 'u-2', callerName: 'bob', livekit: null },
      });
    });

    expect(join).not.toHaveFocus();
    expect(sheetDialog).toHaveAttribute('aria-hidden', 'true');
    expect(sheetDialog.inert).toBe(true);
    const callDialog = screen.getByRole('dialog', { name: 'bob' });
    expect(callDialog).toHaveFocus();
    const decline = screen.getByRole('button', { name: i18n.t('common:actions.decline') });
    const accept = screen.getByRole('button', { name: i18n.t('common:actions.accept') });
    await user.tab();
    expect(decline).toHaveFocus();
    await user.tab();
    expect(accept).toHaveFocus();
    await user.tab();
    expect(decline).toHaveFocus();
    await user.tab({ shift: true });
    expect(accept).toHaveFocus();
    await user.tab({ shift: true });
    expect(decline).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(useVoiceStore.getState().incomingCall).toBeNull();
    expect(sheetDialog.inert).toBe(false);
    expect(sheetDialog).not.toHaveAttribute('aria-hidden');
    expect(join).toHaveFocus();
  });
});
