import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bumpSemver, readShwiftVersion, writeShwiftVersion } from './lib/shwiftRelease.mjs';

try {
  if (process.argv.length !== 3) throw new Error('Usage: pnpm bump:shwift <patch|minor|major|X.Y.Z>');
  const root = resolve(import.meta.dirname, '..');
  const version = bumpSemver(readShwiftVersion(root), process.argv[2]);
  const notes = `docs/releases/${version}.md`;
  mkdirSync(join(root, 'docs/releases'), { recursive: true });
  try {
    writeFileSync(join(root, notes), 'Что нового в Shwift HQ?\n\nКак попробовать: …\n\nНашли баг? Пишите в 🐛・баг-репорты. Есть идея? В 💡・предложения.\n', { flag: 'wx' });
  } catch (error) { if (error.code !== 'EEXIST') throw error; }
  writeShwiftVersion(root, version);
  console.log(`Shwift ${version}. Заполните ${notes}. Для автопубликации добавьте первой строкой <!-- shwik:publish -->, проверьте pnpm release:announce --dry-run и закоммитьте до выкладки.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
