import emojiRegex from 'emoji-regex';

/** Twemoji filenames retain variation selectors only in ZWJ sequences. */
export function emojiToCodepoints(emoji: string): string {
  const icon = emoji.includes('\u200d') ? emoji : emoji.replace(/\ufe0f/g, '');
  return Array.from(icon, char => char.codePointAt(0)!.toString(16)).join('-');
}

export function twemojiUrl(emoji: string): string {
  return `/twemoji/${emojiToCodepoints(emoji)}.svg`;
}

export function splitUnicodeEmoji(text: string) {
  return text.split(new RegExp(`(${emojiRegex().source})`, 'g'));
}
