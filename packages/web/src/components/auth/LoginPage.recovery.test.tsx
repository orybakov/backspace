import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';
import { api, HttpError } from '../../api/client';

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn(() => ({ setOutputDevice: vi.fn(), setVolume: vi.fn() })) },
}));

beforeEach(() => { vi.spyOn(api.instance, 'info').mockRejectedValue(new Error('offline')); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const renderLogin = () => render(<MemoryRouter><LoginPage /></MemoryRouter>);
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name, exact: true }));

describe('LoginPage recovery', () => {
  it.each([false, 'error'])('does not expose recovery when status is %s', async (value) => {
    const status = vi.spyOn(api.recovery, 'status').mockImplementation(async () => {
      if (value === 'error') throw new Error('offline');
      return { enabled: value };
    });
    renderLogin();
    await waitFor(() => expect(status).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Forgot your password?' })).toBeNull();
  });

  it('requests a code without revealing account existence, validates it, and returns to login after reset', async () => {
    vi.spyOn(api.recovery, 'status').mockResolvedValue({ enabled: true });
    const request = vi.spyOn(api.recovery, 'request').mockRejectedValueOnce(new Error('internal SMTP error')).mockResolvedValue({ ok: true });
    const reset = vi.spyOn(api.recovery, 'reset').mockRejectedValueOnce(new HttpError(400, 'Internal reason')).mockResolvedValue({ ok: true });
    renderLogin();
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot your password?' }));
    change('Username', ' owner ');
    change('Recovery email', 'owner@example.test');
    click('Send recovery code');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not request a code. Try again.');
    click('Send recovery code');
    expect(await screen.findByRole('status')).toHaveTextContent('If the username and email match a recovery address, you’ll receive a code.');
    expect(request).toHaveBeenLastCalledWith({ username: 'owner', email: 'owner@example.test' });
    change('Verification code', 'bad-code');
    change('New password', 'reset-password');
    change('Confirm Password', 'reset-password');
    click('Reset password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a code with 12 characters');
    expect(reset).not.toHaveBeenCalled();
    change('Verification code', 'A0B1C2D3E4F5');
    click('Reset password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reset the password.');
    click('Reset password');
    expect(await screen.findByText('Password reset. Log in with your new password.')).toHaveAttribute('role', 'status');
    expect(reset).toHaveBeenLastCalledWith({ username: 'owner', email: 'owner@example.test', code: 'a0b1c2d3e4f5', newPassword: 'reset-password' });
    expect(screen.getByRole('button', { name: /log in/i })).toBeInTheDocument();
  });
});
