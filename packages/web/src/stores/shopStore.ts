import { create } from 'zustand';
import type { CosmeticItemKey, ShopInventoryGrant, ShopClaimRequest } from '@backspace/shared';
import { api } from '../api/client';

interface ShopState {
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

const initialState = {
  claimedKeys: [], grants: [], loading: false, claimingKey: null,
  loadedForUserId: null, error: null,
};

export const useShopStore = create<ShopState>((set, get) => {
  // `sessionSeq` invalidates everything on logout/account switch; `fetchSeq`
  // invalidates only in-flight inventory reads without wedging an active claim.
  let sessionSeq = 0;
  let fetchSeq = 0;

  async function claim(key: string, data: ShopClaimRequest): Promise<void> {
    if (get().claimingKey !== null) return;
    const session = sessionSeq;
    set({ claimingKey: key, loading: false, error: null });
    try {
      const response = await api.shop.claim(data);
      if (session === sessionSeq) set({ claimedKeys: response.claimedItemKeys, grants: response.grants });
    } catch (err) {
      if (session === sessionSeq) set({ error: err instanceof Error ? err.message : 'Claim failed' });
      throw err;
    } finally {
      if (session === sessionSeq) set({ claimingKey: null });
    }
  }

  return {
    ...initialState,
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
      set(initialState);
    },
  };
});
