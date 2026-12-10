import { catalogGame } from '../../utils/gameCatalog';

export function GameArt({ title }: { title: string }) {
  const game = catalogGame(title);
  return game ? <img alt="" key={game.id} onError={event => { event.currentTarget.hidden = true; }} src={`/game-art/${game.id}.webp`} width={64} height={24} className="w-16 h-6 rounded object-cover shrink-0" /> : null;
}
