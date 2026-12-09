import { expect, it } from 'vitest';
import { acceptSoundboard, encodeSoundboard, isBoardSound } from './soundboard';

it('accepts only built-in sounds', () => {
  expect(isBoardSound('tada')).toBe(true);
  expect(isBoardSound('https://evil/x.ogg')).toBe(false);
  expect(isBoardSound(undefined)).toBe(false);
});

it('rate-limits each sender independently', () => {
  expect(acceptSoundboard('a', 10_000)).toBe(true);
  expect(acceptSoundboard('a', 11_000)).toBe(false);
  expect(acceptSoundboard('b', 11_000)).toBe(true);
  expect(acceptSoundboard('a', 12_700)).toBe(false);
  expect(acceptSoundboard('a', 12_800)).toBe(true);
  expect(acceptSoundboard('c', 0, 0)).toBe(true);
  expect(acceptSoundboard('c', 2_999, 0)).toBe(false);
});

it('encodes a JSON data message', () => {
  expect(JSON.parse(new TextDecoder().decode(encodeSoundboard('ding')))).toEqual({ type: 'soundboard', sound: 'ding' });
});
