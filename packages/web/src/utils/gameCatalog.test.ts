import { expect, it } from 'vitest';
import { catalogGame, searchGames } from './gameCatalog';

it('finds a Russian alias and excludes previously saved aliases of the same game', () => {
  expect(searchGames(' КС2 ', [])[0]?.title).toBe('Counter-Strike 2');
  expect(searchGames('counter-strike', ['CS2']).map(game => game.id)).not.toContain(730);
  expect(catalogGame('Дота')?.id).toBe(570);
  expect(catalogGame('My custom title')).toBeUndefined();
});
