import { describe, expect, it } from 'vitest';
import { DEFAULT_AUTH_REDIRECT, safeRedirectPath } from './safeRedirect';

describe('safeRedirectPath', () => {
  it.each([
    '/channels/@me',
    '/channels/@me?tab=friends#top',
    '/join/testcode',
    '/join/abc123%40orbit.example',
    '/join/https%3A%2F%2Forbit.example%2Fjoin%2Fabc123',
    '/shop',
    '/explore',
  ])('preserves valid in-app route %s', (input) => {
    expect(safeRedirectPath(input)).toBe(input);
  });

  it.each([
    null,
    undefined,
    '',
    '/',
    '/login',
    '/register',
    '/api/admin/analytics/founders',
    '//evil.test',
    '///evil.test',
    '/\\evil.test',
    '/\\/evil.test',
    '/join/\revil',
    '/join/\nevil',
    '/join/\tevil',
    '/join/\0evil',
    'https://evil.test/join/abc',
    'javascript:alert(1)',
  ])('rejects unsafe or unallowed path %j', (input) => {
    expect(safeRedirectPath(input)).toBe(DEFAULT_AUTH_REDIRECT);
  });
});
