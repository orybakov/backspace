import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_SLOTS, toCosmeticItemKey, type CatalogCollectionEntry, type CatalogItem, type CosmeticItemKey, type ShopCatalogResponse, type User } from '@backspace/shared';
import { create } from 'zustand';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { ShopPage } from './ShopPage';

const mocks = vi.hoisted(() => ({ getCatalog: vi.fn(), inventory: vi.fn(), claim: vi.fn(), updateProfile: vi.fn() }));
vi.mock('../../api/client', () => ({ api: { shop: { getCatalog: mocks.getCatalog, inventory: mocks.inventory, claim: mocks.claim } } }));
const builtinCatalog: ShopCatalogResponse = { version: 'builtins', updatedAt: 1, scope: 'user', collections: [...COSMETIC_CATALOG_COLLECTIONS], items: [...COSMETIC_CATALOG_ITEMS] };
vi.mock('../../stores/authStore', () => ({ useAuthStore: create(() => ({ user: null, updateProfile: mocks.updateProfile })) }));
let keys: CosmeticItemKey[];
beforeEach(() => {
  vi.clearAllMocks();
  useShopStore.getState().reset();
  keys = ['sound:chime', 'avatar:spectral-crown'];
  const user = { id: 'alice', username: 'Alice', cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', avatar: 'spectral-crown' } } as User;
  useAuthStore.setState({ user });
  mocks.getCatalog.mockResolvedValue(builtinCatalog);
  mocks.inventory.mockImplementation(async () => ({ claimedItemKeys: [...keys], grants: [] }));
  mocks.claim.mockImplementation(async ({ itemKey, collectionTheme }) => {
    keys = [...new Set([...keys, ...(itemKey ? [itemKey] : useShopStore.getState().collections.find(c => c.theme === collectionTheme)!.bundleItemKeys)])];
    return { claimedItemKeys: [...keys], grants: [] };
  });
  mocks.updateProfile.mockImplementation(async ({ cosmetics }) => { useAuthStore.setState({ user: { ...user, cosmetics } }); });
});
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name, exact: true }));
const tab = (name: string) => screen.getByRole('tab', { name, exact: true });
const openTab = (name: string) => fireEvent.click(tab(name));
const selectCollection = (theme: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value: theme } });
const card = (name: string) => within(screen.getByRole('article', { name }));
const fitting = () => within(screen.getByRole('complementary', { name: 'Fitting room' }));
const collectionShelf = (name: string) => within(screen.getByRole('region', { name, exact: true }));
const featured = (container: HTMLElement) => within(container.querySelector<HTMLElement>('.shop-hero')!);
async function openShop() {
  const result = render(<ShopPage />);
  await waitFor(() => expect(useShopStore.getState().loadedForUserId).toBe('alice'));
  await waitFor(() => expect(useShopStore.getState().catalogLoaded).toBe(true));
  return result;
}
it('loads inventory and filters the storefront by collection, category, search and ownership', async () => {
  await openShop();
  expect(mocks.inventory).toHaveBeenCalledTimes(1);
  expect(tab('Collections')).toHaveAttribute('aria-selected', 'true');
  expect(tab('Wardrobe (2)')).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { name: 'MIDNIGHT FROST' }).length).toBeGreaterThan(0);
  expect(collectionShelf('NEON REVENANT').getByRole('button', { name: 'Try on set' })).toBeEnabled();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  const sounds = collectionShelf('Join sound');
  expect(within(sounds.getByRole('article', { name: 'Chime' })).getByRole('button', { name: 'Listen' })).toBeEnabled();
  openTab('All Items');
  expect(screen.getByRole('combobox')).toHaveValue('all');
  selectCollection('neon');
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
  const { container } = await openShop();
  const hero = featured(container);
  fireEvent.click(hero.getByRole('button', { name: 'Claim entire set' }));
  await waitFor(() => expect(mocks.claim).toHaveBeenCalledWith({ collectionTheme: 'midnight' }));
  await hero.findByRole('button', { name: 'Owned · Equip set' });
  const voidShelf = collectionShelf('VOID SOVEREIGN');
  fireEvent.click(voidShelf.getByRole('button', { name: 'Claim entire set' }));
  await waitFor(() => expect(mocks.claim).toHaveBeenCalledWith({ collectionTheme: 'void' }));
  await voidShelf.findByRole('button', { name: 'Owned · Equip set' });
  openTab('All Items');
  fireEvent.click(card('Ghostline').getByRole('button', { name: 'Claim' }));
  await waitFor(() => expect(mocks.claim).toHaveBeenCalledWith({ itemKey: 'plate:ghostline' }));
  await card('Ghostline').findByRole('button', { name: 'Equip' });
});
it('tries mixed slots locally, claims on apply, preserves styling and sound until explicitly clearing all equipment', async () => {
  const { container } = await openShop();
  openTab('All Items');
  expect(screen.getByRole('complementary', { name: 'Fitting room' })).toBeInTheDocument();
  click('Fitting room');
  expect(screen.queryByRole('complementary', { name: 'Fitting room' })).not.toBeInTheDocument();
  click('Fitting room');
  expect(screen.getByRole('complementary', { name: 'Fitting room' })).toBeInTheDocument();
  click('Fitting room');
  expect(screen.queryByRole('complementary', { name: 'Fitting room' })).not.toBeInTheDocument();
  selectCollection('void');
  fireEvent.click(card('Observatory').getByRole('button', { name: 'Try on' }));
  expect(fitting().getByText('Observatory')).toBeInTheDocument();
  selectCollection('sakura');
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
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenLastCalledWith({ cosmetics: { cardFrom: '#123456', cardTo: '#654321' } }));
});

it('keeps unrelated fitting drafts when equipping and unequipping a card', async () => {
  keys.push('frame:observatory');
  await openShop();
  openTab('All Items');
  fireEvent.click(card('Ghostline').getByRole('button', { name: 'Try on' }));
  fireEvent.click(card('Observatory').getByRole('button', { name: 'Try on' }));
  fireEvent.click(card('Observatory').getByRole('button', { name: 'Equip' }));
  await waitFor(() => expect(card('Observatory').getByRole('button', { name: 'Unequip' })).toBeEnabled());
  expect(card('Observatory').getByRole('button', { name: 'Try on' })).toBeInTheDocument();
  expect(card('Ghostline').getByRole('button', { name: 'Remove preview' })).toBeInTheDocument();
  expect(fitting().getByText('Ghostline')).toBeInTheDocument();
  expect(fitting().getByText('1 changed')).toBeInTheDocument();
  fireEvent.click(card('Observatory').getByRole('button', { name: 'Unequip' }));
  await waitFor(() => expect(card('Observatory').getByRole('button', { name: 'Equip' })).toBeEnabled());
  expect(fitting().getByText('Ghostline')).toBeInTheDocument();
  expect(fitting().getByText('1 changed')).toBeInTheDocument();
  expect(fitting().getByRole('button', { name: 'Apply' })).toBeEnabled();
  expect(useAuthStore.getState().user?.cosmetics?.plate).toBeUndefined();
  click('Apply');
  await waitFor(() => expect(fitting().getByRole('button', { name: 'Reset fitting' })).toBeDisabled());
  expect(useAuthStore.getState().user?.cosmetics?.plate).toBe('ghostline');
});

it('clears only collection slots from the fitting draft when equipping a set', async () => {
  const midnight = builtinCatalog.collections.find(set => set.theme === 'midnight')!;
  keys.push(...midnight.bundleItemKeys);
  await openShop();
  fireEvent.click(card('Observatory').getByRole('button', { name: 'Try on' }));
  fireEvent.click(card('Bell').getByRole('button', { name: 'Try on' }));
  fireEvent.click(collectionShelf('MIDNIGHT FROST').getByRole('button', { name: 'Owned · Equip set' }));
  await waitFor(() => expect(screen.getByText('Equipment saved.')).toBeInTheDocument());
  expect(card('Observatory').getByRole('button', { name: 'Try on' })).toBeInTheDocument();
  expect(card('Bell').getByRole('button', { name: 'Remove preview' })).toBeInTheDocument();
  expect(fitting().getByText('Bell')).toBeInTheDocument();
  expect(fitting().getByText('1 changed')).toBeInTheDocument();
  expect(fitting().getByRole('button', { name: 'Apply' })).toBeEnabled();
});

const newPreviewUrl = `/api/shop/assets/${'a'.repeat(64)}.webp`;
const newCollection: CatalogCollectionEntry = {
  theme: 'nebula', title: 'NEBULA', i18n: { en: { title: 'NEBULA VOYAGER' } }, tier: 'collector', availability: 'free', scope: 'user',
  palette: { accent: '#aaffee', gradientFrom: '#112233', gradientTo: '#446688', voiceRgb: '120 200 220' },
  heroAssetUrl: newPreviewUrl,
  items: { avatar: 'nebula-crown', effect: 'nebula-glow', frame: 'nebula-border', plate: 'nebula-card', name: 'nebula-name' },
  bundleItemKeys: ['avatar:nebula-crown', 'effect:nebula-glow', 'frame:nebula-border', 'plate:nebula-card', 'name:nebula-name'],
};
const newItems: CatalogItem[] = COSMETIC_SLOTS.map(slot => ({
  key: toCosmeticItemKey(slot, newCollection.items[slot]), slot, id: newCollection.items[slot],
  collectionTheme: newCollection.theme, collectionTitle: newCollection.title, tier: 'collector', scope: 'user', availability: 'free',
  title: `New ${slot}`, i18n: { en: { title: `Voyager ${slot}` } }, renderSpec: { previewUrl: newPreviewUrl },
}));
function installNewCatalog() {
  mocks.getCatalog.mockResolvedValue({ ...builtinCatalog, version: 'dynamic', collections: [...builtinCatalog.collections, newCollection, { ...newCollection, theme: 'space-only', title: 'Space only', i18n: {}, scope: 'space' }], items: [...builtinCatalog.items, ...newItems, { ...newItems[0]!, key: 'avatar:space-only', id: 'space-only', collectionTheme: 'space-only', scope: 'space', title: 'Space only', i18n: {} }] });
}
it('fetches a twentieth user collection, localizes, filters, tries and equips its dynamically catalogued items', async () => {
  installNewCatalog();
  await openShop();
  expect(mocks.getCatalog).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('heading', { name: 'Space only' })).not.toBeInTheDocument();
  expect(collectionShelf('NEBULA VOYAGER').getByRole('button', { name: 'Try on set' })).toBeEnabled();
  openTab('All Items');
  expect(screen.queryByRole('option', { name: 'Space only' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'NEBULA VOYAGER' })).toHaveValue('nebula');
  selectCollection('nebula');
  expect(screen.getAllByRole('article')).toHaveLength(5);
  click('Avatar frame');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  const article = screen.getByRole('article', { name: 'Voyager avatar' });
  const image = article.querySelector(`img[src="${newPreviewUrl}"]`)!;
  expect(image).toBeInTheDocument();
  fireEvent.error(image);
  expect(image).not.toBeInTheDocument();
  fireEvent.click(card('Voyager avatar').getByRole('button', { name: 'Try on' }));
  expect(within(screen.getByRole('complementary')).getByText('Voyager avatar')).toBeInTheDocument();
  click('Apply');
  await waitFor(() => expect(mocks.claim).toHaveBeenCalledWith({ itemKey: 'avatar:nebula-crown' }));
  await card('Voyager avatar').findByRole('button', { name: 'Unequip' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Only owned' }));
  expect(screen.getAllByRole('article')).toHaveLength(1);
});

it.each(['entitlement_only', 'soft_currency'] as const)('marks %s cosmetics as exclusive while keeping owned items equippable', async availability => {
  keys.push(newItems[1]!.key);
  mocks.getCatalog.mockResolvedValue({ ...builtinCatalog, version: 'restricted',
    collections: [{ ...newCollection, availability }],
    items: [...builtinCatalog.items, ...newItems.map(item => ({ ...item, availability }))],
  });
  const { container } = await openShop();
  const hero = featured(container);
  expect(hero.getByRole('heading', { name: 'NEBULA VOYAGER' })).toBeInTheDocument();
  expect(hero.getByText('Collector series')).toBeInTheDocument();
  expect(hero.queryByText('Free')).not.toBeInTheDocument();
  expect(hero.getByRole('button', { name: 'Claim entire set' })).toBeDisabled();
  const shelf = collectionShelf('NEBULA VOYAGER');
  expect(shelf.getByRole('button', { name: 'Claim entire set' })).toBeDisabled();
  expect(shelf.getByRole('button', { name: 'Try on set' })).toBeEnabled();
  openTab('All Items');
  selectCollection('nebula');
  const unowned = card('Voyager avatar');
  expect(unowned.getByText('Exclusive')).toBeInTheDocument();
  expect(unowned.queryByText('Free')).not.toBeInTheDocument();
  expect(unowned.getByRole('button', { name: 'Claim' })).toBeDisabled();
  expect(unowned.getByRole('button', { name: 'Try on' })).toBeEnabled();
  fireEvent.click(unowned.getByRole('button', { name: 'Try on' }));
  expect(fitting().getByRole('button', { name: 'Apply' })).toBeDisabled();
  click('Reset fitting');
  const owned = card('Voyager effect');
  expect(owned.getByRole('img', { name: 'Owned' })).toBeInTheDocument();
  expect(owned.queryByText('Exclusive')).not.toBeInTheDocument();
  expect(owned.getByRole('button', { name: 'Equip' })).toBeEnabled();
});

it.each(['standard', 'collector'] as const)('does not advertise a mixed %s collection as free or allow claiming the set', async tier => {
  mocks.getCatalog.mockResolvedValue({ ...builtinCatalog, version: 'mixed',
    collections: [{ ...newCollection, tier }],
    items: [...builtinCatalog.items, ...newItems.map((item, index) => ({ ...item, tier, availability: index === 0 ? 'entitlement_only' : 'free' }))],
  });
  const { container } = await openShop();
  const hero = featured(container);
  expect(hero.getByRole('heading', { name: 'NEBULA VOYAGER' })).toBeInTheDocument();
  expect(hero.getByText(tier === 'collector' ? 'Collector series' : 'Exclusive')).toBeInTheDocument();
  expect(hero.queryByText('Free')).not.toBeInTheDocument();
  expect(hero.getByRole('button', { name: 'Claim entire set' })).toBeDisabled();
  const shelf = collectionShelf('NEBULA VOYAGER');
  const claim = shelf.getByRole('button', { name: 'Claim entire set' });
  expect(claim).toBeDisabled();
  fireEvent.click(claim);
  expect(mocks.claim).not.toHaveBeenCalled();
  expect(shelf.getByRole('button', { name: 'Try on set' })).toBeEnabled();
  openTab('All Items');
  selectCollection('nebula');
  expect(card('Voyager effect').getByRole('button', { name: 'Claim' })).toBeEnabled();
});

it('keeps owned archived items and collections off the storefront', async () => {
  keys.push(newItems[0]!.key);
  mocks.getCatalog.mockResolvedValue({ ...builtinCatalog, version: 'archived',
    archivedCollections: [{ ...newCollection, availability: 'archived' }],
    archivedItems: newItems.map(item => ({ ...item, availability: 'archived' })),
  });
  await openShop();
  expect(useShopStore.getState().archivedItems).toHaveLength(newItems.length);
  expect(screen.queryByRole('heading', { name: 'NEBULA VOYAGER' })).not.toBeInTheDocument();
  expect(screen.queryByRole('article', { name: 'Voyager avatar' })).not.toBeInTheDocument();
  openTab('All Items');
  expect(screen.queryByRole('option', { name: 'NEBULA VOYAGER' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Only owned' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Voyager' } });
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  openTab('Wardrobe (3)');
  expect(screen.getByRole('button', { name: /NEBULA VOYAGER/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Voyager avatar' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Voyager effect' })).not.toBeInTheDocument();
  click('Voyager avatar');
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({ cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', avatar: 'nebula-crown' } }));
  expect(mocks.claim).not.toHaveBeenCalled();
});

it('shows full and partial collected sets, equips owned pieces, resets a slot and browses for more', async () => {
  const midnight = builtinCatalog.collections.find(set => set.theme === 'midnight')!;
  keys.push(...midnight.bundleItemKeys);
  const { container } = await openShop();
  openTab('Wardrobe (7)');
  expect(screen.getByRole('heading', { name: 'Collected Sets' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Active Equipment Slots' })).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: 'Live Preview' })).toBeInTheDocument();
  const completeButton = screen.getByRole('button', { name: /MIDNIGHT FROST/ });
  const complete = within(completeButton);
  const partialButton = screen.getByRole('button', { name: /NEON REVENANT/ });
  const partial = within(partialButton);
  expect(complete.getByText('5/5')).toBeInTheDocument();
  expect(partial.getByText('1/5')).toBeInTheDocument();
  expect(partialButton).toBeEnabled();
  expect(partialButton).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: /VOID SOVEREIGN/ })).not.toBeInTheDocument();
  for (const name of ['Avatar frame', 'Profile effect', 'Card border', 'Profile background', 'Colour theme', 'Join sound']) {
    expect(screen.getByRole('button', { name, exact: true })).toBeEnabled();
  }
  expect(screen.getByRole('button', { name: 'Spectral Crown' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Astral Diadem' })).not.toBeInTheDocument();
  fireEvent.click(completeButton);
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({ cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', ...midnight.items } }));
  expect(container.querySelector('.shop-profile.midnight-frame.midnight-effect')).toBeTruthy();
  expect(completeButton).toHaveAttribute('aria-pressed', 'true');
  expect(partialButton).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(partialButton);
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenLastCalledWith({ cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', ...midnight.items, avatar: 'spectral-crown' } }));
  expect(partialButton).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(completeButton);
  await waitFor(() => expect(completeButton).toHaveAttribute('aria-pressed', 'true'));
  click('Card border');
  expect(screen.getByRole('button', { name: 'Pine Garland' })).toHaveAttribute('aria-pressed', 'true');
  click('Unequip');
  const remaining = { ...midnight.items } as Partial<typeof midnight.items>;
  delete remaining.frame;
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenLastCalledWith({ cosmetics: { sound: 'chime', cardFrom: '#123456', cardTo: '#654321', ...remaining } }));
  expect(screen.getByRole('button', { name: 'Unequip' })).toHaveAttribute('aria-pressed', 'true');
  click('Join sound');
  expect(screen.getByRole('button', { name: 'Chime' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Standard' })).toBeEnabled();
  expect(mocks.claim).not.toHaveBeenCalled();
  click('Browse more in Shop →');
  expect(screen.getByRole('searchbox')).toBeInTheDocument();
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