import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../api/client';
import { RecoveryReminder } from './RecoveryReminder';
import { reminderDue, startSignupRecovery } from './recoverySchedule';

let modal: string | null = null;
vi.mock('../../stores/uiStore', () => ({ useUIStore: () => modal }));
const show = () => render(<RecoveryReminder id="local" username="alice" />);
const advance = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(15_000); }); };

beforeEach(() => {
  modal = null;
  vi.useFakeTimers();
  vi.spyOn(api.recovery, 'status').mockResolvedValue({ enabled: true });
  vi.spyOn(api.recovery, 'email').mockResolvedValue({ email: null });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('defers a dismissed offer per account for 30 days and checks again on next visit', async () => {
  const first = show();
  await advance();
  fireEvent.click(screen.getByRole('button', { name: 'Remind me in 30 days' }));
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(reminderDue('other')).toBe(true);
  first.unmount();
  const second = show();
  await advance();
  expect(api.recovery.email).toHaveBeenCalledTimes(1);
  second.unmount();
  vi.setSystemTime(Date.now() + 30 * 86_400_000);
  show();
  await advance();
  expect(screen.getByRole('complementary')).toBeInTheDocument();
});

it('counts from dismissal and returns in a continuous session', async () => {
  show();
  await advance();
  const day = 86_400_000;
  vi.setSystemTime(Date.now() + day);
  fireEvent.click(screen.getByRole('button', { name: 'Remind me in 30 days' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(29 * day); });
  expect(screen.queryByRole('complementary')).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(day); });
  expect(screen.getByRole('complementary')).toBeInTheDocument();
});

it('waits for other dialogs and preserves the current form across them', async () => {
  modal = 'userSettings';
  const view = show();
  await advance();
  expect(reminderDue('local')).toBe(true);
  modal = null;
  view.rerender(<RecoveryReminder id="local" username="alice" />);
  await advance();
  fireEvent.click(screen.getByRole('button', { name: 'Add recovery email' }));
  const field = screen.getByRole('textbox', { name: 'Recovery email' });
  fireEvent.change(field, { target: { value: 'test@example.org' } });
  modal = 'userSettings';
  view.rerender(<RecoveryReminder id="local" username="alice" />);
  expect(field).not.toBeVisible();
  modal = null;
  view.rerender(<RecoveryReminder id="local" username="alice" />);
  expect(screen.getByRole('textbox', { name: 'Recovery email' })).toHaveValue('test@example.org');
});

it('skips confirmed accounts', async () => {
  vi.mocked(api.recovery.email).mockResolvedValue({ email: 'test@example.org' });
  show();
  await advance();
  expect(screen.queryByRole('complementary')).toBeNull();
});

it('does not immediately ask again after skipping email during registration', async () => {
  startSignupRecovery('local', '', 'password123');
  show();
  await advance();
  expect(api.recovery.status).not.toHaveBeenCalled();
});

it('opens verification after signup without waiting for the ordinary reminder', async () => {
  vi.spyOn(api.recovery, 'bind').mockResolvedValue({ ok: true });
  startSignupRecovery('local', 'test@example.org', 'password123');
  await act(async () => { show(); });
  expect(screen.getByRole('button', { name: 'Verify email' })).toBeInTheDocument();
  expect(api.recovery.email).not.toHaveBeenCalled();
});
