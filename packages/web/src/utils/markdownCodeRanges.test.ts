import { describe, expect, it } from 'vitest';
import { markdownCodeRanges, isEscaped } from './markdownCodeRanges';

describe('markdown code ranges', () => {
  const code = (value: string) => markdownCodeRanges(value).map(r => value.slice(r.start, r.end));
  it('matches equal inline runs, ignoring unmatched and escaped openers', () => {
    expect(code('a `b` c ``d`e`` f `g')).toEqual(['`b`', '``d`e``']);
    expect(code('\\`a \\`b')).toEqual([]);
    expect(code('`a\\`')).toEqual(['`a\\`']);
    expect(code('\\\\`a`')).toEqual(['`a`']);
  });
  it('matches fenced blocks by character and minimum closing length', () => {
    expect(code('~~~js\n`x`\n```\n~~~~\n`y`')).toEqual(['~~~js\n`x`\n```\n~~~~', '`y`']);
    expect(code('````\n```\nx')).toEqual(['````\n```\nx']);
  });
  it('detects odd backslash parity', () => {
    expect(isEscaped('\\x', 1)).toBe(true);
    expect(isEscaped('\\\\x', 2)).toBe(false);
  });
});
