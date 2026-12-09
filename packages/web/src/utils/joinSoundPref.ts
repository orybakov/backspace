const KEY = 'backspace.plainJoinSounds';
let plain: boolean | null = null;

/** Whether this listener hears the standard join sound for everyone instead of the sound each person picked. */
export function plainJoinSounds(): boolean {
  if (plain === null) {
    try { plain = localStorage.getItem(KEY) === '1'; } catch { plain = false; }
  }
  return plain;
}

export function setPlainJoinSounds(value: boolean): void {
  plain = value;
  try { if (value) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
