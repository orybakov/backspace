import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useContactAliasStore } from '../../stores/contactAliasStore';
import { ContactAliasEditor } from './ContactAliasEditor';

vi.mock('../../stores/authStore', () => ({ useAuthStore: { getState: () => ({ user: { id: 'me' }, token: 'token', myRowIds: new Map() }) } }));
vi.mock('../../stores/uiStore', () => ({ useUIStore: { getState: () => ({ addToast: vi.fn() }) } }));

afterEach(() => { cleanup(); useContactAliasStore.getState().reset(); vi.unstubAllGlobals(); });

describe('ContactAliasEditor', () => {
  it('creates, edits and removes an alias without reopening the menu-started form', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ aliases: {} })))
      .mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetch);
    await useContactAliasStore.getState().load('token');
    const user = userEvent.setup();
    render(<ContactAliasEditor user={{ id: 'contact' }} origin="" startEditing />);
    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('maxlength', '64');
    await user.type(input, 'Oleg');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: 'Edit private contact name' });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(useContactAliasStore.getState().aliases).toEqual({ contact: 'Oleg' });
    await user.click(screen.getByRole('button', { name: 'Edit private contact name' }));
    expect(screen.getByRole('textbox')).toHaveValue('Oleg');
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), 'New');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: 'Edit private contact name' });
    expect(useContactAliasStore.getState().aliases).toEqual({ contact: 'New' });
    await user.click(screen.getByRole('button', { name: 'Edit private contact name' }));
    expect(screen.getByRole('textbox')).toHaveValue('New');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add private contact name' })).toBeInTheDocument());
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(useContactAliasStore.getState().aliases).toEqual({});
    expect(fetch.mock.calls.slice(1).map(call => JSON.parse(call[1].body))).toEqual([{ alias: 'Oleg' }, { alias: 'New' }, { alias: '' }]);
  });
});
