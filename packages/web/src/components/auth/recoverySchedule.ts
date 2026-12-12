import { api } from '../../api/client';

const month = 30 * 24 * 60 * 60 * 1000;
const key = (id: string) => `shwift:recovery-reminder:${id}`;

export function postponeRecovery(id: string) {
  try { localStorage.setItem(key(id), String(Date.now() + month)); } catch { /* Optional local preference. */ }
}

export function reminderDue(id: string) {
  try { return Number(localStorage.getItem(key(id))) <= Date.now(); } catch { return false; }
}

// Hand only the outcome to the authenticated UI. Never persist signup credentials or email.
let signup: { id: string; sent: Promise<boolean>; expires: number } | undefined;

export function startSignupRecovery(id: string, email: string, currentPassword: string) {
  postponeRecovery(id);
  if (!email) return;
  const sent = api.recovery.bind({ email, currentPassword }).then(() => true, () => false);
  signup = { id, sent, expires: Date.now() + 15 * 60_000 };
}

export function signupResult(id: string) {
  if (signup?.id === id && signup.expires > Date.now()) return signup.sent;
}

export function clearSignupResult(id: string) {
  if (signup?.id === id) signup = undefined;
}
