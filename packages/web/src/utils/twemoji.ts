import emojiRegex from 'emoji-regex';

/** Twemoji filenames retain variation selectors only in ZWJ sequences. */
export function emojiToCodepoints(emoji: string): string {
  const bare = emoji.replace(/\u200b/g, '');
  const icon = bare.includes('\u200d') ? bare : bare.replace(/\ufe0f/g, '');
  return Array.from(icon, char => char.codePointAt(0)!.toString(16)).join('-');
}

export function twemojiUrl(emoji: string): string {
  return `/twemoji/${emojiToCodepoints(emoji)}.webp`;
}

// emoji-regex matches a pair of regional indicators (a flag) but not a lone
// letter 🇦–🇿, which Twemoji also draws.
const LONE_REGIONAL_INDICATOR = '\\uD83C[\\uDDE6-\\uDDFF]';

export function splitUnicodeEmoji(text: string) {
  return text.split(new RegExp(`(${emojiRegex().source}|${LONE_REGIONAL_INDICATOR})`, 'g'));
}
