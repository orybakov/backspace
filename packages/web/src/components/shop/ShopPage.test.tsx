import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { COSMETIC_CATALOG_COLLECTIONS, type CosmeticItemKey, type User } from '@backspace/shared';
import { create } from 'zustand';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { ShopPage } from './ShopPage';

const mocks = vi.hoisted(() => ({ inventory: vi.fn(), claim: vi.fn(), updateProfile: vi.fn() }));
vi.mock('../../api/client', () => ({ api: { shop: { inventory: mocks.inventory, claim: mocks.claim } } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: create(() => ({ user: null, updateProfile: mocks.updateProfile })) }));
let keys: CosmeticItemKey[];
beforeEach(() => {
  vi.clearAllMocks();
  useShopStore.getState().reset();
  keys = ['sound:chime', 'avatar:spectral-crown'];
  const user = { id: 'alice', username: 'Alice', cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', avatar: 'spectral-crown' } } as User;
  useAuthStore.setState({ user });
  mocks.inventory.mockImplementation(async () => ({ claimedItemKeys: [...keys], grants: [] }));
  mocks.claim.mockImplementation(async ({ itemKey, collectionTheme }) => {
    keys = [...new Set([...keys, ...(itemKey ? [itemKey] : COSMETIC_CATALOG_COLLECTIONS.find(c => c.theme === collectionTheme)!.bundleItemKeys)])];
    return { claimedItemKeys: [...keys], grants: [] };
  });
  mocks.updateProfile.mockImplementation(async ({ cosmetics }) => { useAuthStore.setState({ user: { ...user, cosmetics } }); });
});
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name, exact: true }));
const card = (name: string) => within(screen.getByRole('article', { name }));
async function openShop() {
  const result = render(<ShopPage />);
  await waitFor(() => expect(useShopStore.getState().loadedForUserId).toBe('alice'));
  return result;
}
it('loads inventory and filters the storefront by collection, category, search and ownership', async () => {
  await openShop();
  expect(mocks.inventory).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading', { name: 'MIDNIGHT FROST' })).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: 'Fitting room' })).toBeInTheDocument();
  click('NEON REVENANT');
  expect(screen.getAllByRole('article')).toHaveLength(5);
  click('Avatar frame');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  click('All');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Only owned' }));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Only owned' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ghostline' } });
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByRole('article', { name: 'Ghostline' })).toBeInTheDocument();
});
it('claims a set and an individual item', async () => {
  await openShop();
  click('Claim entire set');
  await waitFor(() => expect(mocks.claim).toHaveBeenCalledWith({ collectionTheme: 'midnight' }));
  await screen.findByRole('button', { name: 'Owned · Equip set' });
  fireEvent.click(card('Ghostline').getByRole('button', { name: 'Claim' }));
  await waitFor(() => expect(mocks.claim).toHaveBeenCalledWith({ itemKey: 'plate:ghostline' }));
  await card('Ghostline').findByRole('button', { name: 'Equip' });
});
it('tries mixed slots locally, claims on apply, preserves styling and sound and clears visual equipment', async () => {
  const { container } = await openShop();
  fireEvent.click(card('Observatory').getByRole('button', { name: 'Try on' }));
  fireEvent.click(card('Sakura Rain').getByRole('button', { name: 'Try on' }));
  expect(container.querySelector('.shop-profile.void-frame.sakura-effect')).toBeTruthy();
  expect(mocks.updateProfile).not.toHaveBeenCalled();
  expect(mocks.claim).not.toHaveBeenCalled();
  click('Apply');
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({ cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', avatar: 'spectral-crown', frame: 'observatory', effect: 'sakura-rain' } }));
  expect(mocks.claim).toHaveBeenCalledWith({ itemKey: 'frame:observatory' });
  expect(mocks.claim).toHaveBeenCalledWith({ itemKey: 'effect:sakura-rain' });
  await screen.findByText('Equipment saved.');
  click('Unequip all');
  click('Reset fitting');
  expect(container.querySelector('.shop-profile.void-frame')).toBeTruthy();
  click('Unequip all');
  click('Apply');
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenLastCalledWith({ cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321' } }));
});

it('clears the last visual item cleanly even when only tag and games metadata remain', async () => {
  const metadataOnlyUser = {
    id: 'alice',
    username: 'Alice',
    cosmetics: {
      avatar: 'spectral-crown',
      games: ['Portal 2'],
      gameApps: [{ id: 620, title: 'Portal 2' }],
      tag: { spaceId: 'space-1', text: 'AB', badge: 'star', color: 'sky' },
    },
  } as User;
  useAuthStore.setState({ user: metadataOnlyUser });
  await openShop();
  click('Unequip all');
  click('Apply');
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({
    cosmetics: {
      games: ['Portal 2'],
      gameApps: [{ id: 620, title: 'Portal 2' }],
      tag: { spaceId: 'space-1', text: 'AB', badge: 'star', color: 'sky' },
      cardFrom: null,
    },
  }));
});
