import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DmChannel, MessageWithUser, User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { EMOJI_PLACEHOLDER } from './composerMentions';
import { Message } from './Message';
import { useChatStore } from '../../stores/chatStore';

vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn() }));
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

function makeUser(id: string, username: string, displayName: string | null): User {
  return {
    id,
    username,
    displayName,
    avatar: null,
    banner: null,
    accentColor: null,
    avatarColor: null,
    bio: null,
    status: 'online',
    customStatus: null,
    isAdmin: false,
    createdAt: 1,
    homeInstance: null,
    homeUserId: null,
    replicatedInstances: [],
  };
}

const ORBIT = 'https://orbit.example';
const me = makeUser('me-home', 'alice', 'Alice');
const meOnOrbit = makeUser('me-orbit', 'alice@home.example', 'Alice');
const kaiOnOrbit = makeUser('kai-orbit', 'kai', 'Kai');

// A DM pinned to a remote origin: every id in it is that origin's id.
const remoteDm = {
  id: 'dm-r',
  ownerId: null,
  createdAt: 1,
  members: [meOnOrbit, kaiOnOrbit],
  lastMessage: null,
} as unknown as DmChannel;

function dmMessage(content: string): MessageWithUser {
  return {
    id: `m-${content}`,
    channelId: '',
    dmChannelId: remoteDm.id,
    userId: kaiOnOrbit.id,
    replyToId: null,
    content,
    editedAt: null,
    createdAt: 1,
    user: kaiOnOrbit,
    attachments: [],
    embeds: [],
    reactions: [],
  } as MessageWithUser;
}

function rowOf(message: MessageWithUser): HTMLElement {
  return document.getElementById(`msg-${message.id}`)!;
}

beforeEach(() => {
  useAuthStore.setState({ user: me });
  useAuthStore.getState().recordMyRow(ORBIT, meOnOrbit.id);
  useSpaceStore.setState({
    dmChannels: [remoteDm],
    channelOriginMap: new Map([[remoteDm.id, ORBIT]]),
  });
});

afterEach(() => {
  useAuthStore.setState({ user: null });
  useSpaceStore.setState({ dmChannels: [], channelOriginMap: new Map() });
  useAuthStore.setState({ myRowIds: new Map() });
});

describe('Message mention highlight (#332)', () => {
  it("highlights a mention of my id on the DM's origin", () => {
    const message = dmMessage(`hey <@${meOnOrbit.id}>`);
    render(<Message message={message} isCompact={false} isFirstInGroup previousMessageId={null} />);
    expect(rowOf(message).className).toContain('border-l-accent-amber');
    // The badge resolves the mention to me, in the DM's own id space.
    expect(screen.getByText('@Alice')).toBeInTheDocument();
  });

  it("does not highlight my home id in a DM on another origin (that id is someone else's there)", () => {
    const message = dmMessage(`hey <@${me.id}>`);
    render(<Message message={message} isCompact={false} isFirstInGroup previousMessageId={null} />);
    expect(rowOf(message).className).not.toContain('border-l-accent-amber');
  });

  it('does not highlight my token when it sits inside code', () => {
    const message = dmMessage(`the syntax is \`<@${meOnOrbit.id}>\``);
    render(<Message message={message} isCompact={false} isFirstInGroup previousMessageId={null} />);
    expect(rowOf(message).className).not.toContain('border-l-accent-amber');
  });
});

it('edits custom emoji as its image while saving the original wire token', async () => {
  const token = `<:Happy:https://orbit.example/api/emojis/assets/${'a'.repeat(64)}.webp>`;
  const message = { ...dmMessage(`hi ${token}`), userId: meOnOrbit.id, user: meOnOrbit };
  const original = useChatStore.getState().editMessage;
  const editMessage = vi.fn().mockResolvedValue(undefined);
  useChatStore.setState({ editingMessageId: message.id, editMessage });
  try {
    render(<Message message={message} isCompact={false} isFirstInGroup previousMessageId={null} />);
    const editor = screen.getByRole('textbox');
    expect(editor).toHaveValue('hi ' + EMOJI_PLACEHOLDER);
    expect(document.querySelector(`img[src="https://orbit.example/api/emojis/assets/${'a'.repeat(64)}.webp"]`)).not.toBeNull();
    fireEvent.change(editor, { target: { value: 'hi 🙂', selectionStart: 5 } });
    expect(editor).toHaveValue('hi 🙂');
    fireEvent.input(editor, { inputType: 'historyUndo', target: { value: 'hi ' + EMOJI_PLACEHOLDER, selectionStart: 4 } });
    expect(editor).toHaveValue('hi ' + EMOJI_PLACEHOLDER);
    fireEvent.change(editor, { target: { value: 'hi ' + EMOJI_PLACEHOLDER + ' again', selectionStart: 10 } });
    for (const key of ['Enter', 'Escape']) {
      fireEvent.keyDown(editor, { key, isComposing: true });
      fireEvent.keyDown(editor, { key, keyCode: 229 });
      expect(editMessage).not.toHaveBeenCalled();
      expect(useChatStore.getState().editingMessageId).toBe(message.id);
    }
    fireEvent.keyDown(editor, { key: 'Enter' });
    await waitFor(() => expect(editMessage).toHaveBeenCalledWith(message.id, `hi ${token} again`, remoteDm.id));
  } finally {
    useChatStore.setState({ editingMessageId: null, editMessage: original });
  }
});
