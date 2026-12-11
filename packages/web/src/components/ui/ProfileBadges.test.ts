import { expect, it } from 'vitest';
import { profileBadges } from './ProfileBadges';

const local = { isAdmin: false, createdAt: Date.UTC(2026, 8, 27), homeInstance: null };
const founder = (user: Parameters<typeof profileBadges>[0]) => profileBadges(user).find(b => b.id === 'founder');

it.each([1, 100])('shows assigned founder number %i regardless of creation date', (number) => {
  expect(founder({ ...local, createdAt: Date.UTC(2027, 0, 1), founderNumber: number })).toEqual({ id: 'founder', number });
});

it.each([101, null, 0, -1, 1.5, NaN, Infinity])('does not fall back for invalid or unassigned founder number %s', (number) => {
  expect(founder({ ...local, founderNumber: number })).toBeUndefined();
});

it('never shows the founder badge on replicas', () => {
  expect(founder({ ...local, homeInstance: 'other.example', founderNumber: 1 })).toBeUndefined();
  expect(founder({ ...local, homeInstance: 'other.example' })).toBeUndefined();
});

it('preserves the legacy cutoff only when the number is absent', () => {
  expect(founder(local)).toEqual({ id: 'founder' });
  expect(founder({ ...local, founderNumber: undefined })).toEqual({ id: 'founder' });
  expect(founder({ ...local, createdAt: Date.UTC(2027, 0, 1) })).toBeUndefined();
  expect(founder({ ...local, createdAt: 0 })).toBeUndefined();
});
