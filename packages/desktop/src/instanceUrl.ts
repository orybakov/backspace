import { app } from 'electron';
import path from 'path';
import fs from 'fs';

export function getInstanceUrlPath(): string {
  return path.join(app.getPath('userData'), 'instance-url.json');
}

/** This build ships for one instance: a fresh install opens there without the picker. */
export const DEFAULT_INSTANCE_URL = 'https://voice.shwift.ru';

function readSaved(): { exists: boolean; url: string | null } {
  try {
    const data = JSON.parse(fs.readFileSync(getInstanceUrlPath(), 'utf-8'));
    return { exists: true, url: typeof data.url === 'string' ? data.url : null };
  } catch {
    return { exists: false, url: null };
  }
}

/** The URL the member chose in the picker, or null. */
export function loadInstanceUrl(): string | null {
  return readSaved().url;
}

/** Where to open: the saved choice, the default on a fresh install, or null (picker) after an explicit disconnect. */
export function resolveStartupUrl(): string | null {
  const saved = readSaved();
  return saved.exists ? saved.url : DEFAULT_INSTANCE_URL;
}

export function saveInstanceUrl(url: string): void {
  fs.writeFileSync(getInstanceUrlPath(), JSON.stringify({ url }));
}

export function clearInstanceUrl(): void {
  // Keep a marker so a disconnected install shows the picker instead of reconnecting to the default.
  try {
    fs.writeFileSync(getInstanceUrlPath(), JSON.stringify({ url: null }));
  } catch {
    // userData not writable — ignore
  }
}

export function getPickerPath(): string {
  return path.join(__dirname, '..', 'resources', 'instance-picker.html');
}
