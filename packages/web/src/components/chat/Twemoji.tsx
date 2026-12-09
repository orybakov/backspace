import { useState } from 'react';
import { splitUnicodeEmoji, twemojiUrl } from '../../utils/twemoji';

export function Twemoji({ emoji, size = 22 }: { emoji: string; size?: number }) {
  // Some ZWJ sequences (👁️‍🗨️) are named without their variation selectors.
  const [failed, setFailed] = useState<{ emoji: string; attempts: number }>();
  const attempts = failed?.emoji === emoji ? failed.attempts : 0;
  const stripped = emoji.replace(/\ufe0f/g, '');
  const urls = stripped === emoji ? [twemojiUrl(emoji)] : [twemojiUrl(emoji), twemojiUrl(stripped)];
  return attempts >= urls.length ? <>{emoji}</> : <img data-emoji-text={emoji} src={urls[attempts]} alt={emoji} draggable={false} loading="lazy" className="emoji inline-block object-contain align-middle" style={{ width: size, height: size }} onError={() => setFailed({ emoji, attempts: attempts + 1 })} />;
}

export function UnicodeEmojiText({ text, size }: { text: string; size?: number }) {
  return <>{text.split(/((?:https?:\/\/|www\.)[^\s]+|<[^>]+>)/gi).map((chunk, i) => i % 2 ? chunk : splitUnicodeEmoji(chunk).map((part, j) => j % 2 ? <Twemoji key={`${i}-${j}`} emoji={part} size={size} /> : part))}</>;
}
