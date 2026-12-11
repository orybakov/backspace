import { afterEach, expect, it } from 'vitest';
import { voiceTheme } from './voiceFlair';
import { useShopStore } from '../stores/shopStore';

afterEach(() => useShopStore.getState().reset());

it('takes the collection of the first equipped slot', () => {
  expect(voiceTheme({ cosmetics: { avatar: 'frost-star-ring' } } as never)).toBe('midnight');
  expect(voiceTheme({ cosmetics: { plate: 'ghostline' } } as never)).toBe('neon');
  expect(voiceTheme({ cosmetics: { avatar: 'unknown' } } as never)).toBeUndefined();
  expect(voiceTheme(null)).toBeUndefined();
});

it('resolves newly catalogued equipment before the next equipped slot', () => {
  const user = { cosmetics: { avatar: 'rainbow-ring', frame: 'pine-garland' } };
  expect(voiceTheme(user)).toBe('midnight');
  useShopStore.setState({ items: [{ key: 'avatar:rainbow-ring', slot: 'avatar', id: 'rainbow-ring', collectionTheme: 'rainbow', collectionTitle: 'Rainbow', tier: 'standard', availability: 'free' }] });
  expect(voiceTheme(user)).toBe('rainbow');
});
