import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_STYLE, encodeProfileStyle, decodeProfileStyle, isProfileStyle, sameProfileStyle } from '@backspace/shared';
import { profilePresentation } from './profilePresentation';

const preset = { ...DEFAULT_PROFILE_STYLE, background: 'aurora', frame: 'halo' } as const;
describe('bounded Profile Studio contract', () => {
  it('roundtrips detached canonical presets and collapses default to null', () => {
    const encoded = encodeProfileStyle(preset);
    expect(decodeProfileStyle(encoded)).toEqual(preset);
    expect(decodeProfileStyle(preset)).not.toBe(preset);
    expect(encodeProfileStyle(DEFAULT_PROFILE_STYLE)).toBeNull();
    expect(sameProfileStyle(DEFAULT_PROFILE_STYLE, undefined)).toBe(true);
    expect(sameProfileStyle(preset, null)).toBe(false);
  });
  it.each([
    null, undefined, [], {}, '{', 'x'.repeat(513),
    { ...preset, version: 2 }, { ...preset, background: 'url(javascript:alert(1))' },
    { ...preset, css: 'position:fixed' }, { ...preset, name: { html: '<script/>' } },
    { ...preset, frame: '<svg onload=alert(1)>' }, { ...preset, decoration: 'foreignObject' },
  ])('rejects untrusted shape/value %j and renders harmless defaults', (input) => {
    expect(isProfileStyle(input)).toBe(false);
    expect(decodeProfileStyle(input)).toBeNull();
    const presentation = profilePresentation({ profileStyle: input as typeof preset, accentColor: 'url(x)' });
    expect(presentation.className).toContain('profile-bg-default');
    expect(JSON.stringify(presentation)).not.toContain('url(');
  });
  it('keeps application-owned classes, gradient and readable accent only', () => {
    const presentation = profilePresentation({ profileStyle: preset, accentColor: '#000000' });
    expect(presentation.frame).toBe('halo');
    expect(presentation.style.background).toContain('linear-gradient');
    expect(presentation.style['--profile-accent' as keyof typeof presentation.style]).not.toBe('rgb(0 0 0)');
    expect(profilePresentation({ profileStyle: null, accentColor: null }).style.background).toBeUndefined();
  });
});
