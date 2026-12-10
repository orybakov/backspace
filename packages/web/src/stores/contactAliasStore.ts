import { create } from 'zustand';
import { createApiClient } from '../api/client';

interface ContactAliasState {
  aliases: Record<string, string>;
  ready: boolean;
  generation: number;
  reset: () => void;
  load: (token: string) => Promise<void>;
  save: (targetId: string, alias: string) => Promise<boolean>;
}

let sessionToken: string | null = null;
let pending = new Set<string>();
let loading: Promise<void> | null = null;

export const useContactAliasStore = create<ContactAliasState>((set, get) => ({
  aliases: {},
  ready: false,
  generation: 0,
  reset: () => {
    sessionToken = null;
    pending = new Set();
    loading = null;
    set(state => ({ aliases: {}, ready: false, generation: state.generation + 1 }));
  },
  load: async (token) => {
    if (sessionToken !== token) {
      get().reset();
      sessionToken = token;
    }
    // Once loaded, repeated auth hydration must not overwrite writes with a
    // competing GET. Failed initial loads can still be retried.
    if (get().ready) return;
    if (loading) return loading;
    const scope = get().generation;
    loading = (async () => {
      try {
        const { aliases } = await createApiClient('', () => token).users.getContactAliases();
        if (scope === get().generation) set({ aliases, ready: true });
      } catch { /* Older servers may not offer private aliases. */ }
      finally { if (scope === get().generation) loading = null; }
    })();
    return loading;
  },
  save: async (targetId, value) => {
    const token = sessionToken;
    if (!token || !get().ready || pending.has(targetId)) return false;
    const scope = get().generation;
    const alias = value.trim();
    if (alias.length > 64) return false;
    pending.add(targetId);
    try {
      await createApiClient('', () => token).users.putContactAlias(targetId, alias);
      if (scope !== get().generation) return false;
      set(state => {
        const aliases = { ...state.aliases };
        if (alias) aliases[targetId] = alias;
        else delete aliases[targetId];
        return { aliases };
      });
      return true;
    } finally {
      if (scope === get().generation) pending.delete(targetId);
    }
  },
}));
