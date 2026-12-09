import { expect, it } from 'vitest';
import { profileBadges } from './ProfileBadges';

const ids = (user: Parameters<typeof profileBadges>[0]) => profileBadges(user).map(b => b.id);

it('gives the founder badge to local accounts from 2026 only', () => {
  expect(ids({ isAdmin: false, createdAt: Date.UTC(2026, 8, 27), homeInstance: null } as never)).toContain('founder');
  expect(ids({ isAdmin: false, createdAt: Date.UTC(2027, 0, 1), homeInstance: null } as never)).not.toContain('founder');
  expect(ids({ isAdmin: false, createdAt: Date.UTC(2026, 8, 27), homeInstance: 'other.example' } as never)).not.toContain('founder');
});
