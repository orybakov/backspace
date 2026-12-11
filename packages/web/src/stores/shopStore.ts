import { create } from 'zustand';
import { COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS } from '@backspace/shared';
import type { CatalogCollectionEntry, CatalogItemEntry, CosmeticItemKey, ShopInventoryGrant, ShopClaimRequest } from '@backspace/shared';
import { api } from '../api/client';

interface ShopState {
  catalogVersion: string | null;
  collections: CatalogCollectionEntry[];
  items: CatalogItemEntry[];
  archivedCollections: CatalogCollectionEntry[];
  archivedItems: CatalogItemEntry[];
  catalogLoaded: boolean;
  catalogLoading: boolean;
  catalogError: string | null;
  fetchCatalog: (force?: boolean, expectedVersion?: string) => Promise<void>;
  claimedKeys: CosmeticItemKey[];
  grants: ShopInventoryGrant[];
  loading: boolean;
  claimingKey: string | null;
  loadedForUserId: string | null;
  error: string | null;
  fetchInventory: (userId?: string) => Promise<void>;
  claimItem: (itemKey: CosmeticItemKey) => Promise<void>;
  claimCollection: (collectionTheme: string) => Promise<void>;
  invalidate: () => void;
  reset: () => void;
}

// Server rows are sorted by key; keep the established storefront order of
// bundled collections/items and append new catalog entries in API order.
function builtinFirst<T>(rows: T[], builtinRows: readonly T[], key: (row: T) => string): T[] {
  const rank = new Map(builtinRows.map((row, index) => [key(row), index]));
  return [...rows].sort((a, b) => (rank.get(key(a)) ?? Infinity) - (rank.get(key(b)) ?? Infinity));
}

const initialState = {
  catalogVersion: null,
  collections: [...COSMETIC_CATALOG_COLLECTIONS],
  items: [...COSMETIC_CATALOG_ITEMS],
  archivedCollections: [],
  archivedItems: [],
  catalogLoaded: false,
  catalogLoading: false,
  catalogError: null,
  claimedKeys: [], grants: [], loading: false, claimingKey: null,
  loadedForUserId: null, error: null,
};

export const useShopStore = create<ShopState>((set, get) => {
  // `sessionSeq` invalidates everything on logout/account switch; `fetchSeq`
  // invalidates only in-flight inventory reads without wedging an active claim.
  let sessionSeq = 0;
  let fetchSeq = 0;
  let catalogSeq = 0;

  async function claim(key: string, data: ShopClaimRequest): Promise<void> {
    if (get().claimingKey !== null) return;
    const session = sessionSeq;
    ++fetchSeq;
    set({ claimingKey: key, loading: false, error: null });
    try {
      const response = await api.shop.claim(data);
      if (session === sessionSeq) {
        ++fetchSeq;
        set({ claimedKeys: response.claimedItemKeys, grants: response.grants, loading: false });
      }
    } catch (err) {
      if (session === sessionSeq) set({ error: err instanceof Error ? err.message : 'Claim failed' });
      throw err;
    } finally {
      if (session === sessionSeq) set({ claimingKey: null });
    }
  }

  return {
    ...initialState,
    fetchCatalog: async (force = false, expectedVersion) => {
      if (typeof api?.shop?.getCatalog !== 'function') return;
      if (!force && (get().catalogLoaded || get().catalogLoading)) return;
      const session = sessionSeq;
      // Forced refreshes supersede even an in-flight initial catalog read.
      const seq = ++catalogSeq;
      set({ catalogLoading: true, catalogError: null });
      try {
        let response = force
          ? await api.shop.getCatalog('user', { version: expectedVersion, cache: 'reload' })
          : await api.shop.getCatalog();
        if (session !== sessionSeq || seq !== catalogSeq) return;
        if (expectedVersion && response.version !== expectedVersion) {
          // The version in the WS event is a cache hint, not an ordered revision.
          // Bypass stale intermediaries once; the origin may already have a newer version.
          response = await api.shop.getCatalog('user', { version: `${expectedVersion}-${Date.now()}-${seq}`, cache: 'reload' });
        }
        if (session === sessionSeq && seq === catalogSeq) {
          set({
            catalogVersion: response.version,
            collections: builtinFirst(response.collections, COSMETIC_CATALOG_COLLECTIONS, row => row.theme),
            items: builtinFirst(response.items, COSMETIC_CATALOG_ITEMS, row => row.key),
            archivedCollections: response.archivedCollections ?? [],
            archivedItems: response.archivedItems ?? [],
            catalogLoaded: true,
          });
        }
      } catch (err) {
        if (session === sessionSeq && seq === catalogSeq) {
          set({ catalogError: err instanceof Error ? err.message : 'Catalog fetch failed' });
        }
      } finally {
        if (session === sessionSeq && seq === catalogSeq) set({ catalogLoading: false });
      }
    },
    fetchInventory: async (userId) => {
      if (get().claimingKey !== null) return;
      const session = sessionSeq;
      const fetch = ++fetchSeq;
      const switchingAccount = get().loadedForUserId !== null && get().loadedForUserId !== (userId ?? null);
      set({
        loading: true,
        error: null,
        ...(switchingAccount ? { claimedKeys: [], grants: [], loadedForUserId: null } : {}),
      });
      try {
        const response = await api.shop.inventory();
        if (session === sessionSeq && fetch === fetchSeq) {
          set({ claimedKeys: response.claimedItemKeys, grants: response.grants, loadedForUserId: userId ?? null });
        }
      } catch (err) {
        if (session === sessionSeq && fetch === fetchSeq) {
          set({ error: err instanceof Error ? err.message : 'Inventory fetch failed' });
        }
      } finally {
        if (session === sessionSeq && fetch === fetchSeq) set({ loading: false });
      }
    },
    claimItem: (itemKey) => claim(itemKey, { itemKey }),
    claimCollection: (collectionTheme) => claim(`collection:${collectionTheme}`, { collectionTheme }),
    invalidate: () => {
      ++fetchSeq;
      set({ loadedForUserId: null, loading: false, error: null });
    },
    reset: () => {
      ++sessionSeq;
      ++fetchSeq;
      ++catalogSeq;
      set(initialState);
    },
  };
});
