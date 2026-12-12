import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from '@backspace/shared';

import { Avatar } from './Avatar';
import { getAvatarGradient, getSpaceGradient } from '../../utils/gradients';
import { useUIStore } from '../../stores/uiStore';
import { DEFAULT_AVATARS } from '../../utils/defaultAvatars';
import { SHWIFT_GLYPH } from '../brand/geometry';
import { defaultSilhouette } from '../../utils/defaultSilhouette';

function makeUser(): User {
  return {
    id: 'u-1',
    username: 'ada',
    displayName: 'Ada',
    avatar: null,
    banner: null,
    accentColor: null,
    avatarColor: null,
    bio: null,
    status: 'online',
    customStatus: null,
    isAdmin: false,
    createdAt: 0,
    homeInstance: null,
    homeUserId: null,
    replicatedInstances: [],
  };
}

describe('Avatar', () => {
  beforeEach(() => {
    useUIStore.setState({
      isMobile: false,
      userProfilePopout: { user: null, anchor: null, placement: 'right', member: null },
    });
  });

  it('is presentational: a `user` prop alone does not make it a profile trigger', async () => {
    // `user` carries identity for the gradient, colour and status dot. Passing it
    // must not silently turn the avatar into a popout trigger — otherwise every
    // avatar inside a modal, settings preview or the profile card itself opens a
    // second profile card on top of the surface it lives in (issue #37).
    const { container } = render(<Avatar src={null} name="Ada" size={40} user={makeUser()} />);

    await userEvent.click(container.querySelector('[data-avatar]')!);

    expect(useUIStore.getState().userProfilePopout.user).toBeNull();
  });

  it('is not focusable or clickable-looking without a handler', () => {
    const { container } = render(<Avatar src={null} name="Ada" size={40} user={makeUser()} />);

    expect(container.querySelector('[data-avatar]')!.className).not.toContain('cursor-pointer');
  });

  it('runs an explicit onClick handler', async () => {
    let clicks = 0;
    const { container } = render(<Avatar src={null} name="Ada" size={40} user={makeUser()} onClick={() => { clicks++; }} />);

    await userEvent.click(container.querySelector('[data-avatar]')!);

    expect(clicks).toBe(1);
  });
});

/** The gradient the initials fallback is painted with. */
function fallbackBackground(container: HTMLElement): string {
  return container.querySelector<HTMLElement>('.avatar-fallback')!.style.background;
}

/** How jsdom serialises a gradient written as `linear-gradient(135deg, #rrggbb, #rrggbb)`. */
function asRendered(gradient: string): string {
  const probe = document.createElement('div');
  probe.style.background = gradient;
  return probe.style.background;
}

describe('Avatar palette (#328)', () => {
  it('paints a space with the space palette, as the sidebar icon does', () => {
    // Rose is one of the names the two palettes paint differently.
    const { container } = render(<Avatar src={null} name="Rosewater" palette="space" userId="space-9" avatarColor="rose" />);
    expect(fallbackBackground(container)).toBe(asRendered(getSpaceGradient('space-9', 'Rosewater', 'rose').gradient));
    expect(fallbackBackground(container)).not.toBe(asRendered(getAvatarGradient('space-9', 'Rosewater', 'rose').gradient));
  });

  it('hashes a space without a stored colour into the space palette', () => {
    const { container } = render(<Avatar src={null} name="Tidepool" palette="space" userId="workbench-space-7" avatarColor={null} />);
    expect(fallbackBackground(container)).toBe(asRendered(getSpaceGradient('workbench-space-7', 'Tidepool', null).gradient));
  });

  it('keeps the user palette by default', () => {
    const { container } = render(<Avatar src={null} name="Ada" avatarColor="rose" />);
    expect(fallbackBackground(container)).toBe(asRendered(getAvatarGradient(undefined, 'Ada', 'rose').gradient));
    expect(container.textContent).toBe('A');
  });
});

describe('Avatar default picture', () => {
  it('keeps the same silhouette across names, sizes and replica ids', () => {
    const { container, rerender, getByRole } = render(<Avatar src={null} name="Ada" userId="u-1" />);
    const path = getByRole('img', { name: 'Ada' }).querySelector('path')!;
    expect(path.getAttribute('d')).toBe(SHWIFT_GLYPH);
    const ink = path.getAttribute('fill');
    const background = fallbackBackground(container);
    expect(background).toBe(asRendered(defaultSilhouette('u-1').background));
    rerender(<Avatar name="Ада" size={24} userId="replica" user={{ ...makeUser(), id: 'replica', homeUserId: 'u-1' }} />);
    expect(getByRole('img', { name: 'Ада' }).querySelector('path')?.getAttribute('fill')).toBe(ink);
    expect(fallbackBackground(container)).toBe(background);
  });

  it('makes all 64 distinct pairs reachable for account ids', () => {
    const variants = Array.from({ length: 2048 }, (_, id) => defaultSilhouette(String(id)));
    expect(new Set(variants.map(({ background }) => background)).size).toBe(16);
    expect(new Set(variants.map(({ background, ink }) => background + ink)).size).toBe(64);
  });

  it.each(['missing.webp', 'missing.gif'])('shows a replacement upload after %s failed', (src) => {
    const { container, rerender } = render(<Avatar name="Швик" userId="u-1" src={src} />);
    expect(container.querySelector('.avatar-fallback')).toBeNull();
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('.avatar-fallback svg')).not.toBeNull();
    rerender(<Avatar name="Швик" userId="u-1" src="chosen.webp" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/api/uploads/chosen.webp');
    expect(container.querySelector('.avatar-fallback')).toBeNull();
  });

  it('keeps the built-in collection available for manual selection', () => {
    expect(DEFAULT_AVATARS.length).toBe(48);
  });

  it('leaves space icons with their letter', () => {
    const { container } = render(<Avatar src={null} name="Tidepool" palette="space" userId="space-7" />);
    expect(container.textContent).toBe('T');
  });
});
