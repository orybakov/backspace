import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@backspace/shared';
import { AccountPanel } from './AccountPanel';
import { api, HttpError } from '../../../api/client';
import { useAuthStore } from '../../../stores/authStore';

vi.mock('../../../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn(() => ({ setOutputDevice: vi.fn(), setVolume: vi.fn() })) },
}));
const user: User = {
  id: 'owner', username: 'owner', displayName: 'Owner', avatar: null, banner: null,
  accentColor: null, avatarColor: null, bio: null, customStatus: null, status: 'online',
  isAdmin: false, isDeleted: false, discoverable: true, showActivity: true, createdAt: 1,
  homeInstance: null, homeUserId: null,
};
beforeEach(() => { useAuthStore.setState({ user }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ user: null }); });

describe('AccountPanel recovery email', () => {
  it('does not request recovery data for a remote account', () => {
    useAuthStore.setState({ user: { ...user, homeInstance: 'other.example', homeUserId: 'replica' } });
    const status = vi.spyOn(api.recovery, 'status');
    const email = vi.spyOn(api.recovery, 'email');
    render(<AccountPanel />);
    expect(screen.queryByRole('region', { name: 'Recovery email' })).toBeNull();
    expect(status).not.toHaveBeenCalled();
    expect(email).not.toHaveBeenCalled();
  });

  it('does not fetch an address when recovery is disabled', async () => {
    const status = vi.spyOn(api.recovery, 'status').mockResolvedValue({ enabled: false });
    const email = vi.spyOn(api.recovery, 'email');
    render(<AccountPanel />);
    await waitFor(() => expect(status).toHaveBeenCalled());
    expect(email).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Recovery email' })).toBeNull();
  });

  it('hides the section when the email endpoint fails', async () => {
    vi.spyOn(api.recovery, 'status').mockResolvedValue({ enabled: true });
    const email = vi.spyOn(api.recovery, 'email').mockRejectedValue(new Error('offline'));
    render(<AccountPanel />);
    await waitFor(() => expect(email).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Recovery email' })).toBeNull();
  });

  it('binds, verifies, and removes an address; confirmation errors stay in the form', async () => {
    vi.spyOn(api.recovery, 'status').mockResolvedValue({ enabled: true });
    vi.spyOn(api.recovery, 'email').mockResolvedValue({ email: null });
    const bind = vi.spyOn(api.recovery, 'bind').mockRejectedValueOnce(new HttpError(403, 'Raw error')).mockResolvedValue({ ok: true });
    const verify = vi.spyOn(api.recovery, 'verify').mockResolvedValue({ ok: true, email: 'owner@example.test' });
    const remove = vi.spyOn(api.recovery, 'remove').mockResolvedValue({ ok: true });
    render(<AccountPanel />);
    const section = within(await screen.findByRole('region', { name: 'Recovery email' }));
    const click = (name: string) => fireEvent.click(section.getByRole('button', { name, exact: true }));
    const change = (label: string, value: string) => fireEvent.change(section.getByLabelText(label, { exact: true }), { target: { value } });
    click('Add recovery email');
    change('Recovery email', 'owner@example.test');
    change('Current Password', 'wrong-password');
    click('Send verification code');
    expect(await section.findByRole('alert')).toHaveTextContent('The current password is incorrect.');
    change('Current Password', 'local-password');
    click('Send verification code');
    expect(await section.findByRole('status')).toHaveTextContent('Check your email for the verification code.');
    expect(bind).toHaveBeenLastCalledWith({ currentPassword: 'local-password', email: 'owner@example.test' });
    change('Verification code', 'A0B1C2D3E4F5');
    click('Verify email');
    expect(await section.findByText('owner@example.test')).toBeInTheDocument();
    expect(verify).toHaveBeenCalledWith({ code: 'a0b1c2d3e4f5' });
    click('Remove email');
    change('Current Password', 'local-password');
    click('Remove recovery email');
    expect(await section.findByRole('status')).toHaveTextContent('Recovery email removed.');
    expect(section.getByText('No verified recovery email.')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith({ currentPassword: 'local-password' });
  });
});
