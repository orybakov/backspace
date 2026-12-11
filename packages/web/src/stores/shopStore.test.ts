import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS, type ShopCatalogResponse, type ShopInventoryResponse, type ShopClaimResponse } from '@backspace/shared';
import { api } from '../api/client';
import { useShopStore } from './shopStore';

const { getCatalog, inventory, claim } = vi.hoisted(() => ({ getCatalog: vi.fn(), inventory: vi.fn(), claim: vi.fn() }));
vi.mock('../api/client', () => ({ api: { shop: { getCatalog, inventory, claim } } }));

const response = (version: string): ShopCatalogResponse => ({
  version, updatedAt: 1, scope: 'user',
  collections: [...COSMETIC_CATALOG_COLLECTIONS],
  items: [...COSMETIC_CATALOG_ITEMS],
});

beforeEach(() => {
  useShopStore.getState().reset();
  getCatalog.mockReset();
  inventory.mockReset();
  claim.mockReset();
});

describe('shop catalog store', () => {
  it('renders bundled catalog immediately, deduplicates loads and retains last good catalog on failure', async () => {
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: null, catalogLoaded: false, collections: COSMETIC_CATALOG_COLLECTIONS, items: COSMETIC_CATALOG_ITEMS });
    const catalog = response('v1');
    getCatalog.mockResolvedValueOnce(catalog);
    await Promise.all([useShopStore.getState().fetchCatalog(), useShopStore.getState().fetchCatalog()]);
    await useShopStore.getState().fetchCatalog();
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(getCatalog).toHaveBeenCalledWith();
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: 'v1', catalogLoaded: true, catalogLoading: false });
    getCatalog.mockRejectedValueOnce(new Error('offline'));
    await useShopStore.getState().fetchCatalog(true);
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: 'v1', catalogLoaded: true, catalogLoading: false, catalogError: 'offline' });
    expect(useShopStore.getState().items).toEqual(catalog.items);
  });

  it('forces a reload with the version hint and does not retry a matching version', async () => {
    getCatalog.mockResolvedValueOnce(response('v1')).mockResolvedValueOnce(response('v2'));
    await useShopStore.getState().fetchCatalog();
    await useShopStore.getState().fetchCatalog(true, 'v2');
    expect(getCatalog).toHaveBeenCalledTimes(2);
    expect(getCatalog).toHaveBeenLastCalledWith('user', { version: 'v2', cache: 'reload' });
    expect(useShopStore.getState().catalogVersion).toBe('v2');
  });

  it('reloads even without an announced version', async () => {
    getCatalog.mockResolvedValueOnce(response('v2'));
    await useShopStore.getState().fetchCatalog(true);
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(getCatalog).toHaveBeenCalledWith('user', { cache: 'reload', version: undefined });
  });

  it('retries a stale version only once using a unique URL hint and bypasses cache', async () => {
    getCatalog.mockResolvedValueOnce(response('v1')).mockResolvedValueOnce(response('v1')).mockResolvedValueOnce(response('v3'));
    await useShopStore.getState().fetchCatalog();
    await useShopStore.getState().fetchCatalog(true, 'v2');
    expect(getCatalog).toHaveBeenCalledTimes(3);
    expect(getCatalog).toHaveBeenNthCalledWith(2, 'user', { version: 'v2', cache: 'reload' });
    expect(getCatalog).toHaveBeenNthCalledWith(3, 'user', { version: expect.stringMatching(/^v2-.+/), cache: 'reload' });
    // A different revision from the origin may already supersede the WS event.
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: 'v3', catalogError: null, catalogLoading: false });
  });

  it('does not retry a superseded version mismatch', async () => {
    let finishOld!: (value: ShopCatalogResponse) => void;
    getCatalog.mockReturnValueOnce(new Promise<ShopCatalogResponse>(resolve => { finishOld = resolve; }));
    const old = useShopStore.getState().fetchCatalog(true, 'v2');
    getCatalog.mockResolvedValueOnce(response('v3'));
    await useShopStore.getState().fetchCatalog(true, 'v3');
    finishOld(response('v1'));
    await old;
    expect(getCatalog).toHaveBeenCalledTimes(2);
    expect(useShopStore.getState().catalogVersion).toBe('v3');
  });

  it('retains the last good catalog when the cache-busting retry fails', async () => {
    getCatalog.mockResolvedValueOnce(response('v1')).mockResolvedValueOnce(response('stale')).mockRejectedValueOnce(new Error('offline'));
    await useShopStore.getState().fetchCatalog();
    await useShopStore.getState().fetchCatalog(true, 'v2');
    expect(getCatalog).toHaveBeenCalledTimes(3);
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: 'v1', catalogLoaded: true, catalogError: 'offline', catalogLoading: false });
  });

  it('stores archived metadata separately, clears it on legacy responses and reset', async () => {
    const archivedItems = [{ ...COSMETIC_CATALOG_ITEMS[0]!, availability: 'archived' as const }];
    const archivedCollections = [{ ...COSMETIC_CATALOG_COLLECTIONS[0]!, availability: 'archived' as const }];
    const catalog = { ...response('archived'), archivedItems, archivedCollections };
    expect(useShopStore.getState()).toMatchObject({ archivedItems: [], archivedCollections: [] });
    getCatalog.mockResolvedValueOnce(catalog);
    await useShopStore.getState().fetchCatalog();
    expect(useShopStore.getState()).toMatchObject({ archivedItems, archivedCollections, items: catalog.items, collections: catalog.collections });
    getCatalog.mockResolvedValueOnce(response('legacy'));
    await useShopStore.getState().fetchCatalog(true);
    expect(useShopStore.getState()).toMatchObject({ archivedItems: [], archivedCollections: [] });
    getCatalog.mockResolvedValueOnce(catalog);
    await useShopStore.getState().fetchCatalog(true);
    useShopStore.getState().reset();
    expect(useShopStore.getState()).toMatchObject({ archivedItems: [], archivedCollections: [] });
  });

  it('retains the bundled fallback after an initial failure and retries on a normal fetch', async () => {
    getCatalog.mockRejectedValueOnce(new Error('offline'));
    await useShopStore.getState().fetchCatalog();
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: null, catalogLoaded: false, catalogLoading: false, catalogError: 'offline', collections: COSMETIC_CATALOG_COLLECTIONS, items: COSMETIC_CATALOG_ITEMS });
    getCatalog.mockResolvedValueOnce(response('recovered'));
    await useShopStore.getState().fetchCatalog();
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: 'recovered', catalogLoaded: true, catalogError: null });
  });

  it('does nothing when a partial API mock lacks getCatalog', async () => {
    const original = api.shop.getCatalog;
    const partial = api.shop as Partial<typeof api.shop>;
    delete partial.getCatalog;
    try {
      await useShopStore.getState().fetchCatalog(true);
      expect(useShopStore.getState()).toMatchObject({ catalogVersion: null, catalogLoaded: false, catalogLoading: false, catalogError: null });
    } finally {
      partial.getCatalog = original;
    }
  });

  it.each(['before', 'after'])('supersedes an initial catalog read that completes %s the forced reload', async arrival => {
    let finishOld!: (value: ShopCatalogResponse) => void;
    let finishFresh!: (value: ShopCatalogResponse) => void;
    getCatalog.mockReturnValueOnce(new Promise<ShopCatalogResponse>(resolve => { finishOld = resolve; }));
    getCatalog.mockReturnValueOnce(new Promise<ShopCatalogResponse>(resolve => { finishFresh = resolve; }));
    const old = useShopStore.getState().fetchCatalog();
    expect(useShopStore.getState()).toMatchObject({ catalogLoaded: false, catalogLoading: true });
    const fresh = useShopStore.getState().fetchCatalog(true);
    expect(getCatalog).toHaveBeenCalledTimes(2);
    expect(getCatalog).toHaveBeenNthCalledWith(2, 'user', { version: undefined, cache: 'reload' });
    if (arrival === 'before') {
      finishOld(response('v1'));
      await old;
      expect(useShopStore.getState()).toMatchObject({ catalogVersion: null, catalogLoaded: false, catalogLoading: true });
    }
    const updated = { ...response('v2'), items: COSMETIC_CATALOG_ITEMS.slice(1) };
    finishFresh(updated);
    await fresh;
    if (arrival === 'after') {
      finishOld(response('v1'));
      await old;
    }
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: 'v2', catalogLoaded: true, catalogLoading: false, catalogError: null, items: updated.items });
  });

  it('discards replies from a reset session', async () => {
    let finishSession!: (value: ShopCatalogResponse) => void;
    getCatalog.mockReturnValueOnce(new Promise<ShopCatalogResponse>(resolve => { finishSession = resolve; }));
    const previousSession = useShopStore.getState().fetchCatalog(true);
    useShopStore.getState().reset();
    finishSession(response('old-session'));
    await previousSession;
    expect(useShopStore.getState()).toMatchObject({ catalogVersion: null, catalogLoaded: false, catalogLoading: false, catalogError: null, collections: COSMETIC_CATALOG_COLLECTIONS, items: COSMETIC_CATALOG_ITEMS });
  });
});

const claimed: ShopClaimResponse = {
  claimedItemKeys: ['sound:chime'],
  grants: [{ itemKey: 'sound:chime', source: 'free_claim', grantedAt: 1 }],
  newlyClaimed: ['sound:chime'],
};

describe('shop claim and inventory races', () => {
  it.each(['during', 'after'])('ignores an inventory response arriving %s a claim', async arrival => {
    let finishInventory!: (value: ShopInventoryResponse) => void;
    let finishClaim!: (value: ShopClaimResponse) => void;
    inventory.mockReturnValueOnce(new Promise<ShopInventoryResponse>(resolve => { finishInventory = resolve; }));
    claim.mockReturnValueOnce(new Promise<ShopClaimResponse>(resolve => { finishClaim = resolve; }));
    const read = useShopStore.getState().fetchInventory('alice');
    const write = useShopStore.getState().claimItem('sound:chime');
    expect(useShopStore.getState()).toMatchObject({ claimingKey: 'sound:chime', loading: false });
    await useShopStore.getState().fetchInventory('alice');
    expect(inventory).toHaveBeenCalledTimes(1);
    const stale: ShopInventoryResponse = { claimedItemKeys: ['avatar:spectral-crown'], grants: [] };
    if (arrival === 'during') {
      finishInventory(stale);
      await read;
      expect(useShopStore.getState()).toMatchObject({ claimedKeys: [], claimingKey: 'sound:chime', loadedForUserId: null });
    }
    finishClaim(claimed);
    await write;
    if (arrival === 'after') {
      finishInventory(stale);
      await read;
    }
    expect(useShopStore.getState()).toMatchObject({ claimedKeys: claimed.claimedItemKeys, grants: claimed.grants, claimingKey: null, loading: false, error: null });
    inventory.mockResolvedValueOnce(claimed);
    await useShopStore.getState().fetchInventory('alice');
    expect(useShopStore.getState().loadedForUserId).toBe('alice');
  });

  it('ignores a stale inventory error and lets an invalidated claim complete', async () => {
    let failInventory!: (err: Error) => void;
    let finishClaim!: (value: ShopClaimResponse) => void;
    inventory.mockReturnValueOnce(new Promise<ShopInventoryResponse>((_, reject) => { failInventory = reject; }));
    claim.mockReturnValueOnce(new Promise<ShopClaimResponse>(resolve => { finishClaim = resolve; }));
    const read = useShopStore.getState().fetchInventory('alice');
    const write = useShopStore.getState().claimCollection('midnight');
    useShopStore.getState().invalidate();
    failInventory(new Error('stale inventory error'));
    await read;
    expect(useShopStore.getState()).toMatchObject({ error: null, claimingKey: 'collection:midnight' });
    finishClaim(claimed);
    await write;
    expect(useShopStore.getState()).toMatchObject({ claimedKeys: claimed.claimedItemKeys, grants: claimed.grants, claimingKey: null, loading: false, error: null });
  });

  it('does not invalidate the new session inventory when a previous session claim completes', async () => {
    let finishClaim!: (value: ShopClaimResponse) => void;
    let finishInventory!: (value: ShopInventoryResponse) => void;
    claim.mockReturnValueOnce(new Promise<ShopClaimResponse>(resolve => { finishClaim = resolve; }));
    const write = useShopStore.getState().claimItem('sound:chime');
    useShopStore.getState().reset();
    inventory.mockReturnValueOnce(new Promise<ShopInventoryResponse>(resolve => { finishInventory = resolve; }));
    const read = useShopStore.getState().fetchInventory('bob');
    finishClaim(claimed);
    await write;
    expect(useShopStore.getState()).toMatchObject({ claimedKeys: [], loading: true });
    finishInventory({ claimedItemKeys: ['avatar:spectral-crown'], grants: [] });
    await read;
    expect(useShopStore.getState()).toMatchObject({ claimedKeys: ['avatar:spectral-crown'], loadedForUserId: 'bob', loading: false });
  });
});
