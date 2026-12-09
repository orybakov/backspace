const KEY = 'backspace.frequentEmojis.v1';
const HALF_LIFE = 14 * 24 * 60 * 60 * 1000;
interface Entry { value: string; count: number; lastUsed: number }
function read(): Entry[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(entries) ? entries.filter((e): e is Entry => e && typeof e.value === 'string' && Number.isFinite(e.count) && e.count > 0 && Number.isFinite(e.lastUsed)) : [];
  } catch { return []; }
}
function ranked(entries: Entry[], now = Date.now()) {
  const score = (e: Entry) => e.count * 0.5 ** ((now - e.lastUsed) / HALF_LIFE);
  return entries.sort((a, b) => score(b) - score(a) || b.lastUsed - a.lastUsed);
}
export function recordEmojiUse(value: string) {
  const entries = read();
  const prior = entries.find(e => e.value === value);
  const now = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(ranked([...entries.filter(e => e.value !== value), { value, count: (prior?.count ?? 0) + 1, lastUsed: now }], now).slice(0, 100))); } catch { /* storage unavailable */ }
}
export function getFrequentEmojis(limit = Infinity): string[] {
  return ranked(read()).slice(0, limit).map(e => e.value);
}
