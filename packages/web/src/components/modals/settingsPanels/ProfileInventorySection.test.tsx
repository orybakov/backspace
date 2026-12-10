import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { NEON_REVENANT, toCosmeticItemKey, type User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { useShopStore } from '../../../stores/shopStore';
import { useUIStore } from '../../../stores/uiStore';
import { ProfileInventorySection } from './ProfileInventorySection';
import { api } from '../../../api/client';

vi.mock('../../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn(() => ({})) } }));
const metadata = { cardFrom: '#123456', cardTo: '#654321', font: 'mono', nameFx: 'glow', sound: 'chime', games: ['Game'], gameApps: [{ id: 1, title: 'Game' }], tag: { spaceId: 'local', text: 'AB', badge: 'star', color: 'sky' } } as const;
const user = { id: 'alice', username: 'Alice', cosmetics: { ...metadata, games: [...metadata.games], gameApps: [...metadata.gameApps], frame: NEON_REVENANT.frame } } as User;
function Inventory() {
  const current = useAuthStore(s => s.user)!;
  return <ProfileInventorySection user={current} />;
}
beforeEach(() => {
  useAuthStore.setState({ user, token: 'token' });
  useShopStore.getState().reset();
  useShopStore.setState({ loadedForUserId: user.id, claimedKeys: [toCosmeticItemKey('avatar', NEON_REVENANT.avatar)] });
  useUIStore.setState({ isMobile: false, activeModal: 'userSettings', mobileStack: [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ user: null, token: null }); useShopStore.getState().reset(); });
it('shows claimed and equipped visual items, not the full catalog', () => {
  render(<Inventory />);
  expect(screen.getByRole('button', { name: /Spectral Crown/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /Revenant Chassis/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: /Ghostline|Observatory/ })).toBeNull();
});
it('equips and removes items while preserving profile metadata', async () => {
  const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...useAuthStore.getState().user!, ...data }) as User);
  render(<Inventory />);
  fireEvent.click(screen.getByRole('button', { name: /Spectral Crown/ }));
  await waitFor(() => expect(screen.getByRole('button', { name: /Spectral Crown/ })).toHaveAttribute('aria-pressed', 'true'));
  expect(update).toHaveBeenLastCalledWith({ cosmetics: { ...user.cosmetics, avatar: NEON_REVENANT.avatar } });
  fireEvent.click(screen.getByRole('button', { name: /Revenant Chassis/ }));
  await waitFor(() => expect(screen.queryByRole('button', { name: /Revenant Chassis/ })).toBeNull());
  expect(update).toHaveBeenLastCalledWith({ cosmetics: { ...metadata, avatar: NEON_REVENANT.avatar } });
});
it('loads inventory for the signed-in user if not already loaded', async () => {
  useShopStore.getState().reset();
  const fetch = vi.spyOn(api.shop, 'inventory').mockResolvedValue({ claimedItemKeys: [], grants: [] });
  render(<Inventory />);
  await waitFor(() => expect(useShopStore.getState().loadedForUserId).toBe(user.id));
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('closes settings and navigates to the shop', () => {
  function Location() { return <output>{useLocation().pathname}</output>; }
  render(<MemoryRouter><Inventory /><Location /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Open Cosmetics Shop' }));
  expect(useUIStore.getState().activeModal).toBeNull();
  expect(screen.getByText('/shop')).toBeInTheDocument();
});
it('opens a mobile shop screen without a router', () => {
  useUIStore.setState({ isMobile: true });
  render(<Inventory />);
  fireEvent.click(screen.getByRole('button', { name: 'Open Cosmetics Shop' }));
  expect(useUIStore.getState().activeModal).toBeNull();
  expect(useUIStore.getState().mobileStack.at(-1)?.screen).toBe('shop');
});

it('invalidates and refreshes shop inventory when equipment changes through authStore.updateProfile', async () => {
  const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...useAuthStore.getState().user!, ...data }) as User);
  const fetch = vi.spyOn(api.shop, 'inventory').mockResolvedValue({
    claimedItemKeys: [toCosmeticItemKey('avatar', NEON_REVENANT.avatar), toCosmeticItemKey('frame', NEON_REVENANT.frame)],
    grants: [],
  });
  render(<Inventory />);
  fireEvent.click(screen.getByRole('button', { name: /Spectral Crown/ }));
  await waitFor(() => expect(update).toHaveBeenCalled());
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(useShopStore.getState().claimedKeys).toContain(toCosmeticItemKey('frame', NEON_REVENANT.frame));
});

it('drops stale in-flight inventory responses when invalidated mid-flight and recovers on retry', async () => {
  useShopStore.getState().reset();
  let resolveSlow!: (v: { claimedItemKeys: never[]; grants: never[] }) => void;
  const slow = new Promise<{ claimedItemKeys: never[]; grants: never[] }>(r => { resolveSlow = r; });
  const freshKey = toCosmeticItemKey('plate', NEON_REVENANT.plate);
  const fetch = vi.spyOn(api.shop, 'inventory')
    .mockImplementationOnce(() => slow)
    .mockRejectedValueOnce(new Error('Network down'))
    .mockResolvedValueOnce({ claimedItemKeys: [freshKey], grants: [] });

  const first = useShopStore.getState().fetchInventory(user.id);
  useShopStore.getState().invalidate();
  resolveSlow({ claimedItemKeys: [], grants: [] });
  await first;
  expect(useShopStore.getState().loadedForUserId).toBeNull();

  render(<Inventory />);
  await screen.findByRole('button', { name: 'Retry' });
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(useShopStore.getState().loadedForUserId).toBe(user.id));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(useShopStore.getState().claimedKeys).toEqual([freshKey]);
});

it('does not wedge an active claim when invalidate() runs mid-flight', async () => {
  useShopStore.getState().reset();
  const claimedKey = toCosmeticItemKey('frame', NEON_REVENANT.frame);
  let resolveClaim!: (v: { claimedItemKeys: [typeof claimedKey]; grants: never[]; newlyClaimed: [typeof claimedKey] }) => void;
  vi.spyOn(api.shop, 'claim').mockImplementationOnce(() => new Promise(r => { resolveClaim = r; }));

  const pending = useShopStore.getState().claimItem(claimedKey);
  expect(useShopStore.getState().claimingKey).toBe(claimedKey);
  useShopStore.getState().invalidate();
  resolveClaim({ claimedItemKeys: [claimedKey], grants: [], newlyClaimed: [claimedKey] });
  await pending;
  expect(useShopStore.getState().claimingKey).toBeNull();
  expect(useShopStore.getState().claimedKeys).toEqual([claimedKey]);
});
