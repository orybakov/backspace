import { useState } from 'react';
import { catalogGame } from '../../utils/gameCatalog';

export function GameArt({ title, id }: { title: string; id?: number }) {
  const local = catalogGame(title);
  const src = id ? `/api/games/art/${id}` : local ? `/game-art/${local.id}.webp` : null;
  return src ? <GameImage key={src} src={src} fallback={local && (!id || local.id === id) ? `/game-art/${local.id}.webp` : undefined} /> : null;
}
function GameImage({ src, fallback }: { src: string; fallback?: string }) {
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(false);
  return hidden ? null : <img alt="" src={failed ? fallback : src} onError={() => {
    if (!failed && fallback && fallback !== src) setFailed(true); else setHidden(true);
  }} width={64} height={24} className="w-16 h-6 rounded object-cover shrink-0" />;
}
