import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { setLanguage } from '../../i18n';
import { api } from '../../api/client';
import type { User } from '@backspace/shared';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';

const authState = {
  login: vi.fn(),
  isLoading: false,
  initSession: vi.fn(),
};

vi.mock('../../stores/authStore', () => ({
  useAuthStore: (selector: (state: typeof authState) => unknown) => selector(authState),
}));

vi.mock('../../stores/transferStore', () => ({
  useTransferStore: {
    getState: () => ({ startUpload: vi.fn() }),
  },
}));

vi.mock('../../api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../api/client')>();
  return {
    ...original,
    api: {
      recovery: { status: vi.fn(async () => ({ enabled: false })), bind: vi.fn() },
      instance: {
        // Keep instance metadata pending: neither navigation prompt depends on it,
        // and avoiding a state update keeps these tests focused on link semantics.
        info: vi.fn(() => new Promise(() => {})),
      },
      auth: {
        checkInvite: vi.fn(),
        checkUsername: vi.fn(async () => ({ available: true })),
        register: vi.fn(),
      },
      users: {
        update: vi.fn(),
      },
    },
  };
});

describe('authentication navigation prompts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['en', 'Register'],
    ['de', 'Registrieren'],
    ['ru', 'Зарегистрироваться'],
  ] as const)('navigates from login to registration in %s', async (language, linkLabel) => {
    await setLanguage(language);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/login?redirect=%2Fchannels%2F%40me']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<div>Registration destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: linkLabel });
    expect(link).toHaveAttribute('href', '/register?redirect=%2Fchannels%2F%40me');

    await user.click(link);
    expect(screen.getByText('Registration destination')).toBeInTheDocument();
  });

  it.each([
    ['en', 'Log In'],
    ['de', 'Anmelden'],
    ['ru', 'Войти'],
  ] as const)('navigates from registration to login in %s', async (language, linkLabel) => {
    await setLanguage(language);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/register?redirect=%2Fchannels%2F%40me']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<div>Login destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: linkLabel });
    expect(link).toHaveAttribute('href', '/login?redirect=%2Fchannels%2F%40me');

    await user.click(link);
    expect(screen.getByText('Login destination')).toBeInTheDocument();
  });

  it.each([
    ['/channels/@me', 'Channels destination', '/login?redirect=%2Fchannels%2F%40me'],
    ['/join/testcode', 'Join destination', '/login?redirect=%2Fjoin%2Ftestcode'],
    ['/join/https%3A%2F%2Forbit.example%2Fjoin%2Fabc', 'Encoded join destination', '/login?redirect=%2Fjoin%2Fhttps%253A%252F%252Forbit.example%252Fjoin%252Fabc'],
    ['//evil.test', 'Channels destination', '/login'],
    ['/\\evil.test', 'Channels destination', '/login'],
    ['https://evil.test/join/abc', 'Channels destination', '/login'],
  ])('R2-01: registers with redirect %s and reaches %s', async (redirect, destination, expectedLoginHref) => {
    await setLanguage('en');
    const user = userEvent.setup();
    const registeredUser: User = {
      id: 'registered', username: 'alice', displayName: null, avatar: null, banner: null,
      accentColor: null, avatarColor: null, bio: null, status: 'online', customStatus: null,
      isAdmin: false, createdAt: Date.now(), homeInstance: null, homeUserId: null, replicatedInstances: [],
    };
    vi.mocked(api.auth.register).mockResolvedValue({ token: 'registration-token', user: registeredUser });
    const withEmail = redirect === '/channels/@me';
    vi.mocked(api.recovery.status).mockResolvedValueOnce({ enabled: true });
    vi.mocked(api.recovery.bind).mockClear();
    if (withEmail) vi.mocked(api.recovery.bind).mockRejectedValueOnce(new Error('offline'));
    const { container } = render(
      <MemoryRouter initialEntries={[`/register?redirect=${encodeURIComponent(redirect)}`]}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/join/testcode" element={<div>Join destination</div>} />
          <Route path="/join/:inviteCode" element={<div>Encoded join destination</div>} />
          <Route path="/channels/@me" element={<div>Channels destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Log In' })).toHaveAttribute('href', expectedLoginHref);
    const username = container.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    const passwords = container.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]');
    if (!username || passwords.length !== 2) throw new Error('Missing registration credentials');
    const email = await screen.findByLabelText('Recovery email (optional)');
    expect(email).not.toBeRequired();
    if (withEmail) await user.type(email, 'test@example.org');
    await user.type(username, 'alice');
    await user.type(passwords[0], 'password123');
    await user.type(passwords[1], 'password123');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText(destination)).toBeInTheDocument();
    expect(api.auth.register).toHaveBeenCalledWith({ username: 'alice', password: 'password123', displayName: undefined, avatarColor: undefined });
    expect(authState.initSession).toHaveBeenCalledWith('registration-token', registeredUser);
    if (withEmail) expect(api.recovery.bind).toHaveBeenCalledWith({ email: 'test@example.org', currentPassword: 'password123' });
    else expect(api.recovery.bind).not.toHaveBeenCalled();
    localStorage.removeItem('backspace_token');
  });

  it.each([
    ['/join/https%3A%2F%2Forbit.example%2Fjoin%2Fabc', 'Encoded join destination'],
    ['/\\evil.test', 'Channels destination'],
  ])('R2-01: logs in with redirect %s and reaches %s', async (redirect, destination) => {
    await setLanguage('en');
    const user = userEvent.setup();
    authState.login.mockResolvedValueOnce(undefined);
    const { container } = render(
      <MemoryRouter initialEntries={[`/login?redirect=${encodeURIComponent(redirect)}`]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/join/:inviteCode" element={<div>Encoded join destination</div>} />
          <Route path="/channels/@me" element={<div>Channels destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const username = container.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    const password = container.querySelector<HTMLInputElement>('input[autocomplete="current-password"]');
    if (!username || !password) throw new Error('Missing login credentials');
    await user.type(username, 'alice');
    await user.type(password, 'password123');
    await user.click(screen.getByRole('button', { name: 'Log In' }));

    expect(await screen.findByText(destination)).toBeInTheDocument();
  });
});
