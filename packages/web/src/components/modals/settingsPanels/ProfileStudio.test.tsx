import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_PROFILE_STYLE, type ProfileStyle, type User } from '@backspace/shared';
import { ProfileStudio } from './ProfileStudio';

const user: User = {
  id: 'alice', username: 'alice', displayName: 'Alice', avatar: null, banner: null,
  accentColor: null, avatarColor: null, bio: 'Hello', customStatus: 'Building', status: 'online',
  isAdmin: false, isDeleted: false, discoverable: true, showActivity: true, createdAt: 1,
  homeInstance: null, homeUserId: null,
};
const saved: ProfileStyle = { ...DEFAULT_PROFILE_STYLE, background: 'ocean', frame: 'halo' };
const change = vi.fn();
function Workbench() {
  const [draft, setDraft] = useState<ProfileStyle | null>(saved);
  return <>
    <ProfileStudio user={user} style={draft} onChange={next => { change(next); setDraft(next); }} onReset={() => setDraft(null)}
      bannerSrc={null} bannerFallback="#123456" avatarSrc={null}>
      <input aria-label="Existing bio control" defaultValue={user.bio ?? ''} />
    </ProfileStudio>
    <button onClick={() => setDraft(saved)}>Cancel draft</button>
  </>;
}
afterEach(() => { cleanup(); change.mockClear(); });
describe('Profile Studio workbench', () => {
  it('applies interactive presets instantly without server/localStorage effects', () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    render(<Workbench />);
    const preview = document.querySelector('[data-profile-preview]')!;
    expect(preview.className).toContain('profile-bg-ocean');
    const backgrounds = within(screen.getByRole('group', { name: 'Background' }));
    fireEvent.click(backgrounds.getByRole('button', { name: 'Aurora' }));
    expect(preview.className).toContain('profile-bg-aurora');
    expect(backgrounds.getByRole('button', { name: 'Aurora' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(screen.getByRole('group', { name: 'Decoration' })).getByRole('button', { name: 'Stars' }));
    expect(preview.className).toContain('profile-decor-stars');
    expect(preview.textContent).toContain('Alice');
    expect(preview.textContent).toContain('Building');
    expect(screen.getAllByLabelText('Existing bio control')).toHaveLength(1);
    expect(storage).not.toHaveBeenCalled();
    storage.mockRestore();
  });
  it('reset is preview-only and cancel restores saved choices', () => {
    render(<Workbench />);
    fireEvent.click(screen.getByRole('button', { name: 'Reset styling' }));
    expect(document.querySelector('[data-profile-preview]')!.className).toContain('profile-bg-default');
    expect(user.status).toBe('online');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel draft' }));
    expect(document.querySelector('[data-profile-preview]')!.className).toContain('profile-bg-ocean');
    expect(document.querySelector('.profile-frame-halo')).toBeTruthy();
  });
  it('supports keyboard-only preset selection', async () => {
    render(<Workbench />);
    const keyboard = userEvent.setup();
    await keyboard.tab(); // reset
    await keyboard.tab(); // original background
    await keyboard.tab(); // Aurora
    expect(within(screen.getByRole('group', { name: 'Background' })).getByRole('button', { name: 'Aurora' })).toHaveFocus();
    await keyboard.keyboard('{Enter}');
    expect(document.querySelector('[data-profile-preview]')!.className).toContain('profile-bg-aurora');
  });
});
