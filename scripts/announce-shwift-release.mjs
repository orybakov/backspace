import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { announceShwiftRelease, DEFAULT_API_URL, DEFAULT_UPDATES_CHANNEL_ID, reserveRelease } from './lib/shwiftRelease.mjs';

try {
  const flag = { type: 'boolean' };
  const text = { type: 'string' };
  let args;
  try {
    ({ values: args } = parseArgs({ options: { 'dry-run': flag, apply: flag, version: text,
      'api-url': text, 'channel-id': text, user: text, 'password-file': text } }));
  } catch { throw new Error('Invalid release:announce arguments (see docs/systems/releases.md)'); }
  if (args.apply && args['dry-run']) throw new Error('Choose either --dry-run or --apply');
  const production = new URL(args['api-url'] ?? DEFAULT_API_URL).origin === DEFAULT_API_URL
    && (args['channel-id'] ?? DEFAULT_UPDATES_CHANNEL_ID) === DEFAULT_UPDATES_CHANNEL_ID;
  const result = await announceShwiftRelease({ rootDir: resolve(import.meta.dirname, '..'),
    beforePublish: production ? reserveRelease : undefined,
    dryRun: !args.apply, version: args.version, apiUrl: args['api-url'], channelId: args['channel-id'],
    username: args.user, passwordFile: args['password-file'] });
  console.log(`${result.status} · ${result.channelId}\n\n${result.post}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
