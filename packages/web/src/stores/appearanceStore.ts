import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export const THEMES = ['aether', 'cyberpunk', 'oled'] as const;
export type Theme = typeof THEMES[number];
export type MessageDensity = 'comfortable' | 'compact';
export interface AppearancePreferences {
  theme: Theme;
  accent: string | null;
  density: MessageDensity;
  animations: boolean;
  /** Seasonal event decorations (art, snow, sleigh); local to this device. */
  seasonal: boolean;
}
export const DEFAULT_APPEARANCE: AppearancePreferences = {
  theme: 'aether', accent: null, density: 'comfortable', animations: true, seasonal: true,
};

export function normalizeAppearance(value: unknown): AppearancePreferences {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    theme: THEMES.some(theme => theme === input.theme) ? input.theme as Theme : 'aether',
    accent: typeof input.accent === 'string' && /^#[\da-f]{6}$/i.test(input.accent)
      ? input.accent.toLowerCase() : null,
    density: input.density === 'compact' ? 'compact' : 'comfortable',
    animations: typeof input.animations === 'boolean' ? input.animations : true,
    seasonal: typeof input.seasonal === 'boolean' ? input.seasonal : true,
  };
}

interface AppearanceState extends AppearancePreferences {
  update: (preferences: Partial<AppearancePreferences>) => void;
  reset: () => void;
  storageAvailable: boolean;
}

// Private browsing, quota exhaustion or corrupt JSON must not prevent boot.
// The current session still works, but the editor reports failed persistence.
const storage = {
  getItem: (name: string): string | null => {
    try {
      const value = localStorage.getItem(name);
      if (value !== null) JSON.parse(value);
      return value;
    } catch { return null; }
  },
  setItem: (name: string, value: string): void => {
    try { localStorage.setItem(name, value); }
    catch {
      queueMicrotask(() => {
        if (useAppearanceStore.getState().storageAvailable) useAppearanceStore.setState({ storageAvailable: false });
      });
    }
  },
  removeItem: (name: string): void => {
    try { localStorage.removeItem(name); } catch { /* Session preferences remain usable. */ }
  },
};

export const useAppearanceStore = create<AppearanceState>()(persist(
  (set, get) => ({
    ...DEFAULT_APPEARANCE,
    storageAvailable: true,
    update: preferences => set(normalizeAppearance({ ...get(), ...preferences })),
    reset: () => set({ ...DEFAULT_APPEARANCE }),
  }),
  {
    name: 'backspace-appearance',
    version: 1,
    storage: createJSONStorage(() => storage),
    partialize: state => ({ theme: state.theme, accent: state.accent, density: state.density, animations: state.animations, seasonal: state.seasonal }),
    merge: (stored, current) => ({ ...current, ...normalizeAppearance(stored) }),
    migrate: stored => normalizeAppearance(stored),
  },
));
