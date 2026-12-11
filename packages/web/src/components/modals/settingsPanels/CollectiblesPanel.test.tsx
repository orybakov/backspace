vi.mock('../../../stores/spaceStore', () => ({ useSpaceStore: (select: (state: { spaces: unknown[] }) => unknown) => select({ spaces: mocks.spaces }) }));
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NEON_REVENANT, type User } from '@backspace/shared';
import { CollectiblesPanel } from './CollectiblesPanel';

const mocks = vi.hoisted(() => ({ spaces: [] as unknown[], user: null as User | null, updateProfile: vi.fn().mockResolvedValue(undefined) }));
const { updateProfile } = mocks;
vi.mock('../../../stores/authStore', () => ({ useAuthStore: Object.assign((select: (store: { updateProfile: typeof updateProfile }) => unknown) => select({ updateProfile }), { getState: () => ({ user: mocks.user }) }) }));

it('browses without changing NEON and applies mixed slots in one update', async () => {
  const member = { id: 'alice', username: 'Alice', cosmetics: NEON_REVENANT } as User;
    const { container } = render(<CollectiblesPanel user={member} />);
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
    click('VOID SOVEREIGN');
    expect(container.querySelector('.neon-frame')).toBeTruthy();
    click(/Observatory/);
    click('SAKURA.EXE');
    click(/Sakura Rain/);
    expect(container.querySelector('.void-frame.sakura-effect.neon-name')).toBeTruthy();
    expect(updateProfile).not.toHaveBeenCalled();
    click('Apply selection');
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ cosmetics: { ...NEON_REVENANT, frame: 'observatory', effect: 'sakura-rain' } }));
    await screen.findByText('Equipment saved.');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ghostline' } });
    expect(screen.getByRole('button', { name: /Ghostline/ })).toHaveAttribute('aria-pressed', 'true');
}, 30_000);

it('wears only a home space tag and removes it without changing the saved outfit', async () => {
  const tag = { text: 'AB', badge: 'star', color: 'sky' } as const;
  mocks.spaces = [{ id: 'local', name: 'Local space', serverTag: tag }, { id: 'remote', name: 'Remote space', serverTag: tag, _instanceOrigin: 'https://remote.test' }];
  const member = { id: 'alice', username: 'Alice', cosmetics: NEON_REVENANT } as User;
  mocks.user = member;
  const { rerender } = render(<CollectiblesPanel user={member} />);
  expect(screen.queryByText('Remote space')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Local space/ }));
  await waitFor(() => expect(updateProfile).toHaveBeenLastCalledWith({ cosmetics: { ...NEON_REVENANT, tag: { spaceId: 'local' } } }));
  mocks.user = { ...member, cosmetics: { ...NEON_REVENANT, tag: { ...tag, spaceId: 'local' } } };
  rerender(<CollectiblesPanel user={mocks.user} />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove tag' }));
  await waitFor(() => expect(updateProfile).toHaveBeenLastCalledWith({ cosmetics: { ...NEON_REVENANT, tag: null } }));
  mocks.spaces = [];
});
