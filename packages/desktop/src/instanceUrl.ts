import { app } from 'electron';
import path from 'path';
import fs from 'fs';

export function getInstanceUrlPath(): string {
  return path.join(app.getPath('userData'), 'instance-url.json');
}

/** This build ships for one instance: it opens there until the member connects elsewhere. */
export const DEFAULT_INSTANCE_URL = 'https://voice.shwift.ru';

export function loadInstanceUrl(): string | null {
  try {
    const data = JSON.parse(fs.readFileSync(getInstanceUrlPath(), 'utf-8'));
    return typeof data.url === 'string' ? data.url : DEFAULT_INSTANCE_URL;
  } catch {
    return DEFAULT_INSTANCE_URL;
  }
}

export function saveInstanceUrl(url: string): void {
  fs.writeFileSync(getInstanceUrlPath(), JSON.stringify({ url }));
}

export function clearInstanceUrl(): void {
  try {
    fs.unlinkSync(getInstanceUrlPath());
  } catch {
    // File may not exist — ignore
  }
}

export function getPickerPath(): string {
  return path.join(__dirname, '..', 'resources', 'instance-picker.html');
}
