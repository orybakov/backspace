import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InterfaceStudio } from './InterfaceStudio';
import { DEFAULT_APPEARANCE, useAppearanceStore } from '../../../stores/appearanceStore';
import { initializeAppearance } from '../../../platform/appearance';

let stop: () => void;
beforeEach(() => { useAppearanceStore.setState({ ...DEFAULT_APPEARANCE, storageAvailable: true }); stop = initializeAppearance(); });
afterEach(() => { cleanup(); stop(); });

describe('Interface Studio', () => {
  it('edits real root preferences and preview without a save/reload/API', () => {
    render(<InterfaceStudio />);
    fireEvent.click(screen.getByRole('radio', { name: 'OLED Black' }));
    expect(document.documentElement.dataset.theme).toBe('oled');
    fireEvent.change(screen.getByLabelText('Message density'), { target: { value: 'compact' } });
    expect(document.documentElement.dataset.messageDensity).toBe('compact');
    fireEvent.click(screen.getByLabelText('Interface animations'));
    expect(document.documentElement.dataset.animations).toBe('off');
    fireEvent.change(screen.getByLabelText('Custom color'), { target: { value: '#ffffff' } });
    expect(useAppearanceStore.getState().accent).toBe('#ffffff');
    expect(screen.getByLabelText('Live preview')).toBeTruthy();
    expect(document.querySelectorAll('.message-row').length).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Reset appearance' }));
    expect(useAppearanceStore.getState()).toMatchObject(DEFAULT_APPEARANCE);
  });
  it('supports keyboard focus and native radio arrow-key selection', async () => {
    const user = userEvent.setup();
    render(<InterfaceStudio />);
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Aether Drift' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Cyberpunk Neon' })).toBeChecked();
    expect(useAppearanceStore.getState().theme).toBe('cyberpunk');
  });
  it('resets only accent when choosing the theme accent', () => {
    render(<InterfaceStudio />);
    fireEvent.click(screen.getByRole('radio', { name: 'Cyberpunk Neon' }));
    fireEvent.click(screen.getByRole('button', { name: 'Accent color #167f94' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use theme accent' }));
    expect(useAppearanceStore.getState()).toMatchObject({ theme: 'cyberpunk', accent: null });
  });
  it('reports non-persistence explicitly', () => {
    useAppearanceStore.setState({ storageAvailable: false });
    render(<InterfaceStudio />);
    expect(screen.getByRole('alert').textContent).toContain('cannot save');
  });
});
