import { UnicodeEmojiText } from './Twemoji';
import { useState } from 'react';
import { parseCustomEmojiTokens } from '@backspace/shared/src/emojis';

export function CustomEmoji({ name, url, size = 22 }: { name: string; url: string; size?: number }) {
  const [failed, setFailed] = useState<string>();
  const label = `:${name}:`;
  return failed === url ? <>{label}</> : <img data-emoji-text={label} src={url} title={label} alt={label} loading="lazy" draggable={false} referrerPolicy="no-referrer" className="inline-block object-contain align-middle" style={{ width: size, height: size }} onError={() => setFailed(url)} />;
}

export function EmojiText({ text }: { text: string }) {
  return <>{parseCustomEmojiTokens(text).map((part, i) => part.type === 'emoji' ? <CustomEmoji key={i} name={part.name} url={part.url} /> : <UnicodeEmojiText key={i} text={part.text} />)}</>;
}
