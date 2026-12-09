import { expect, it } from 'vitest';
import { voiceTheme } from './voiceFlair';

it('takes the collection of the first equipped slot', () => {
  expect(voiceTheme({ cosmetics: { avatar: 'frost-star-ring' } } as never)).toBe('midnight');
  expect(voiceTheme({ cosmetics: { plate: 'ghostline' } } as never)).toBe('neon');
  expect(voiceTheme({ cosmetics: { avatar: 'unknown' } } as never)).toBeUndefined();
  expect(voiceTheme(null)).toBeUndefined();
});
