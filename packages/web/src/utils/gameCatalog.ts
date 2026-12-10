import games from './gameCatalog.json';

const aliases: Record<number, string[]> = {
  730: ['cs2', 'кс2', 'кс', 'counter-strike: global offensive'], 570: ['дота', 'дота 2'],
  620: ['портал 2'], 400: ['портал'], 292030: ['ведьмак 3'], 1091500: ['киберпанк'],
  252490: ['раст'], 271590: ['гта 5', 'gta v'], 105600: ['террария'], 1174180: ['rdr2'],
};
const normalize = (s: string) => s.trim().toLowerCase();
const entries = games.map(game => ({ ...game, terms: [game.title, ...(aliases[game.id] ?? [])].map(normalize) }));
export const catalogGame = (title: string) => entries.find(g => g.terms.includes(normalize(title)));
export function searchGames(query: string, selected: readonly string[]) {
  const q = normalize(query);
  const skip = new Set(selected.map(title => catalogGame(title)?.id));
  return q ? entries.filter(g => !skip.has(g.id) && g.terms.some(term => term.includes(q))).slice(0, 8) : [];
}
