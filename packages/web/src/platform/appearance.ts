import { useAppearanceStore, type AppearancePreferences, type Theme } from '../stores/appearanceStore';

// Only overrides to the existing Aether contract, not a parallel design system.
const THEME_TOKENS: Record<Theme, Record<string, string>> = {
  aether: {},
  cyberpunk: {
    '--bg-base': '8 8 18', '--bg-channel': '16 15 31', '--bg-chat': '12 12 24',
    '--bg-members': '16 15 31', '--bg-elevated': '31 28 50', '--bg-input': '9 9 21',
    '--border-hard': '44 35 67', '--border-soft': '56 44 80',
    '--text-primary': '245 241 255', '--text-secondary': '177 169 196',
    '--text-tertiary': '156 146 179', '--text-category': '156 146 179', '--text-message': '226 220 238',
    '--accent-mint': '106 243 206', '--accent-sky': '101 222 255', '--accent-rose': '255 140 202',
    '--glass-bg': 'rgba(16, 15, 31, 0.78)', '--glass-modal-bg': 'rgba(16, 15, 31, 0.94)',
  },
  oled: {
    '--bg-base': '0 0 0', '--bg-channel': '0 0 0', '--bg-chat': '0 0 0',
    '--bg-members': '0 0 0', '--bg-elevated': '20 20 20', '--bg-input': '12 12 12',
    '--border-hard': '48 48 48', '--border-soft': '38 38 38',
    '--text-primary': '250 250 250', '--text-secondary': '180 180 180',
    '--text-tertiary': '150 150 150', '--text-category': '150 150 150', '--text-message': '230 230 230',
    '--glass-bg': 'rgba(0, 0, 0, 0.96)', '--glass-modal-bg': 'rgb(0, 0, 0)',
  },
};
export const THEME_ACCENTS: Record<Theme, string> = { aether: '#7c6cf6', cyberpunk: '#ad4de0', oled: '#7c6cf6' };
const ownedTokens = new Set(Object.values(THEME_TOKENS).flatMap(tokens => Object.keys(tokens)));
const accentTokens = ['--accent-primary', '--accent-primary-hover', '--accent-primary-active'];

/** Readable links/focus on every theme's structural surface, even for black. */
export function readableAccent(hex: string): number[] {
  let channels = [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
  while (luminance(channels) < 0.32) {
    channels = channels.map(value => Math.ceil(value * 0.95 + 255 * 0.05));
  }
  return channels;
}

function luminance(channels: number[]): number {
  const linear = channels.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

/** Preserve the hue, lowering bright accents until white action text is readable. */
export function accessibleAccent(hex: string): number[] {
  let channels = [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
  while (1.05 / (luminance(channels) + 0.05) < 4.5) {
    channels = channels.map(value => Math.floor(value * 0.95));
  }
  return channels;
}

/** Hide or restore the release event locally; the event itself keeps running for everyone else. */
function applySeason(preferences: AppearancePreferences, root: HTMLElement) {
  if (!preferences.seasonal && root.dataset.event) {
    root.dataset.eventPaused = root.dataset.event;
    delete root.dataset.event;
  } else if (preferences.seasonal && root.dataset.eventPaused) {
    root.dataset.event = root.dataset.eventPaused;
    delete root.dataset.eventPaused;
  }
}

/** The release event, even while this device has its decorations switched off. */
export function seasonalEvent(root = document.documentElement): string | undefined {
  return root.dataset.event ?? root.dataset.eventPaused;
}

let defaultThemeColor: string | null = null;

/** Browser chrome follows the event palette only while its decorations are shown. */
function syncThemeColor(winter: boolean, root: HTMLElement) {
  if (root !== document.documentElement) return;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  defaultThemeColor ??= meta.getAttribute('content');
  const color = winter ? '#070f22' : defaultThemeColor;
  if (color) meta.setAttribute('content', color);
}

export function applyAppearance(preferences: AppearancePreferences, root = document.documentElement): void {
  applySeason(preferences, root);
  const winter = root.dataset.event === 'winter-lights';
  syncThemeColor(winter, root);
  for (const token of ownedTokens) root.style.removeProperty(token);
  if (!winter) {
    for (const [token, value] of Object.entries(THEME_TOKENS[preferences.theme])) root.style.setProperty(token, value);
  }
  for (const token of [...accentTokens, '--accent-primary-foreground']) root.style.removeProperty(token);
  if (!winter && (preferences.accent !== null || preferences.theme === 'cyberpunk')) {
    const hex = preferences.accent ?? THEME_ACCENTS[preferences.theme];
    root.style.setProperty('--accent-primary-foreground', readableAccent(hex).join(' '));
    const channels = accessibleAccent(hex);
    accentTokens.forEach((token, index) => {
      root.style.setProperty(token, channels.map(channel => Math.round(channel * (1 - index * 0.09))).join(' '));
    });
  }
  root.dataset.theme = winter ? 'winter-lights' : preferences.theme;
  root.dataset.messageDensity = preferences.density;
  root.dataset.animations = preferences.animations ? 'on' : 'off';
}

export function isMotionReduced(): boolean {
  return !useAppearanceStore.getState().animations
    || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function initializeAppearance(): () => void {
  applyAppearance(useAppearanceStore.getState());
  const unsubscribe = useAppearanceStore.subscribe(state => applyAppearance(state));
  // Keep device-local preferences coherent between tabs, without broadcasting
  // any appearance to the account, room, federation or other participants.
  const onStorage = (event: StorageEvent) => {
    if (event.key === 'backspace-appearance' || event.key === null) void useAppearanceStore.persist.rehydrate();
  };
  window.addEventListener('storage', onStorage);
  return () => { unsubscribe(); window.removeEventListener('storage', onStorage); };
}
