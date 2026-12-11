import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { NEON_REVENANT, toCosmeticItemKey, type CatalogItem, type User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { useShopStore } from '../../../stores/shopStore';
import { useUIStore } from '../../../stores/uiStore';
import { ProfileInventorySection } from './ProfileInventorySection';
import { api } from '../../../api/client';

const playSound = vi.hoisted(() => vi.fn());
vi.mock('../../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn(() => ({ playSound })) } }));
const metadata = { cardFrom: '#123456', cardTo: '#654321', font: 'mono', nameFx: 'glow', sound: 'chime', games: ['Game'], gameApps: [{ id: 1, title: 'Game' }], tag: { spaceId: 'local', text: 'AB', badge: 'star', color: 'sky' } } as const;
const user = { id: 'alice', username: 'Alice', cosmetics: { ...metadata, games: [...metadata.games], gameApps: [...metadata.gameApps], frame: NEON_REVENANT.frame } } as User;
function Inventory() {
  const current = useAuthStore(s => s.user)!;
  return <ProfileInventorySection user={current} />;
}
beforeEach(() => {
  playSound.mockClear();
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
it('renders newly catalogued claimed items and switches dynamic join sounds without losing metadata', async () => {
  const visual: CatalogItem = { key: 'avatar:rainbow-ring', slot: 'avatar', id: 'rainbow-ring', title: 'Rainbow Halo', collectionTheme: 'rainbow', collectionTitle: 'Rainbow', tier: 'standard', availability: 'free' };
  const sound: CatalogItem = { key: 'sound:rainbow-tone', slot: 'sound', id: 'rainbow-tone', title: 'Rainbow Tone', collectionTheme: null, collectionTitle: null, tier: 'standard', availability: 'free', i18n: { en: { title: 'Rainbow Chords' } }, renderSpec: { audioUrl: `/api/shop/assets/${'a'.repeat(64)}.ogg` } };
  const locked: CatalogItem = { ...sound, key: 'sound:locked-tone', id: 'locked-tone', title: 'Locked Tone', i18n: undefined, availability: 'entitlement_only' };
  const claimedKeys = [visual.key];
  const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...useAuthStore.getState().user!, ...data }) as User);
  vi.spyOn(api.shop, 'inventory').mockResolvedValue({ claimedItemKeys: claimedKeys, grants: [] });
  render(<Inventory />);
  expect(screen.queryByRole('button', { name: /Rainbow Halo/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Rainbow Chords' })).toBeNull();
  act(() => useShopStore.setState({ items: [...useShopStore.getState().items, visual, sound, locked], claimedKeys }));
  expect(screen.getByRole('button', { name: /Rainbow Halo/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByRole('button', { name: 'Locked Tone' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Rainbow Chords' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Rainbow Chords' })).toHaveAttribute('aria-pressed', 'true'));
  expect(update).toHaveBeenLastCalledWith({ cosmetics: { ...user.cosmetics, sound: sound.id } });
  await waitFor(() => expect(playSound).toHaveBeenCalledWith('join_rainbow-tone', expect.objectContaining({ volume: expect.any(Number), url: sound.renderSpec!.audioUrl })));
  fireEvent.click(screen.getByRole('button', { name: 'Standard' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Standard' })).toHaveAttribute('aria-pressed', 'true'));
  const remainingCosmetics = { ...user.cosmetics };
  delete remainingCosmetics.sound;
  expect(update).toHaveBeenLastCalledWith({ cosmetics: remainingCosmetics });
  await waitFor(() => expect(playSound).toHaveBeenCalledWith('user_join', expect.objectContaining({ volume: expect.any(Number) })));
});

it('loads archived claimed and equipped items and sounds, excluding unowned archive entries', async () => {
  const visual: CatalogItem = { key: 'avatar:retired-halo', slot: 'avatar', id: 'retired-halo', title: 'Retired Halo', collectionTheme: null, collectionTitle: null, tier: 'standard', availability: 'archived' };
  const frame: CatalogItem = { ...visual, key: 'frame:retired-frame', slot: 'frame', id: 'retired-frame', title: 'Retired Frame' };
  const sound: CatalogItem = { ...visual, key: 'sound:retired-tone', slot: 'sound', id: 'retired-tone', title: 'Retired Tone', renderSpec: { audioUrl: `/api/shop/assets/${'b'.repeat(64)}.ogg` } };
  const locked: CatalogItem = { ...sound, key: 'sound:unowned-tone', id: 'unowned-tone', title: 'Unowned Tone' };
  const unowned: CatalogItem = { ...visual, key: 'avatar:unowned-halo', id: 'unowned-halo', title: 'Unowned Halo' };
  const cosmetics = { ...user.cosmetics, frame: frame.id, sound: sound.id };
  useAuthStore.setState({ user: { ...user, cosmetics } });
  const { items, collections } = useShopStore.getState();
  vi.spyOn(api.shop, 'getCatalog').mockResolvedValue({ version: 'archive', updatedAt: 1, scope: 'user', items, collections, archivedItems: [visual, frame, sound, locked, unowned] });
  const claimedKeys = [visual.key, sound.key];
  useShopStore.setState({ claimedKeys });
  vi.spyOn(api.shop, 'inventory').mockResolvedValue({ claimedItemKeys: claimedKeys, grants: [] });
  const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...useAuthStore.getState().user!, ...data }) as User);
  render(<Inventory />);
  const halo = await screen.findByRole('button', { name: /Retired Halo/ });
  expect(halo).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /Retired Frame/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Retired Tone' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: /Unowned Halo|Unowned Tone/ })).toBeNull();
  fireEvent.click(halo);
  await waitFor(() => expect(halo).toHaveAttribute('aria-pressed', 'true'));
  expect(update).toHaveBeenLastCalledWith({ cosmetics: { ...cosmetics, avatar: visual.id } });
  fireEvent.click(halo);
  await waitFor(() => expect(halo).toHaveAttribute('aria-pressed', 'false'));
  fireEvent.click(screen.getByRole('button', { name: 'Standard' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Retired Tone' })).toHaveAttribute('aria-pressed', 'false'));
  fireEvent.click(screen.getByRole('button', { name: 'Retired Tone' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Retired Tone' })).toHaveAttribute('aria-pressed', 'true'));
  await waitFor(() => expect(playSound).toHaveBeenCalledWith('join_retired-tone', expect.objectContaining({ url: sound.renderSpec!.audioUrl })));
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
