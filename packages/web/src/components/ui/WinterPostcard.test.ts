import { describe, expect, it } from 'vitest';
import { celebratedYear, daysUntilNewYear } from './WinterPostcard';

describe('daysUntilNewYear', () => {
  it('counts calendar days and celebrates in early January', () => {
    expect(daysUntilNewYear(new Date(2026, 11, 7, 23, 59))).toBe(25);
    expect(daysUntilNewYear(new Date(2026, 11, 31, 0, 1))).toBe(1);
    expect(daysUntilNewYear(new Date(2027, 0, 1, 0, 0))).toBe(0);
    expect(daysUntilNewYear(new Date(2027, 0, 15))).toBe(351);
    expect(daysUntilNewYear(new Date(2026, 2, 29, 12))).toBe(278);
  });
});

describe('celebratedYear', () => {
  it('names the coming year in December and the new one in early January', () => {
    expect(celebratedYear(new Date(2026, 11, 8))).toBe(2027);
    expect(celebratedYear(new Date(2027, 0, 3))).toBe(2027);
    expect(celebratedYear(new Date(2027, 0, 20))).toBe(2028);
  });
});
