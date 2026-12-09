import { useState } from 'react';
import { splitUnicodeEmoji, twemojiUrl } from '../../utils/twemoji';

export function Twemoji({ emoji, size = 22 }: { emoji: string; size?: number }) {
  const [failed, setFailed] = useState<string>();
  return failed === emoji ? <>{emoji}</> : <img data-emoji-text={emoji} src={twemojiUrl(emoji)} alt={emoji} draggable={false} loading="lazy" className="emoji inline-block object-contain align-middle" style={{ width: size, height: size }} onError={() => setFailed(emoji)} />;
}

export function UnicodeEmojiText({ text, size }: { text: string; size?: number }) {
  return <>{text.split(/((?:https?:\/\/|www\.)[^\s]+|<[^>]+>)/gi).map((chunk, i) => i % 2 ? chunk : splitUnicodeEmoji(chunk).map((part, j) => j % 2 ? <Twemoji key={`${i}-${j}`} emoji={part} size={size} /> : part))}</>;
}
