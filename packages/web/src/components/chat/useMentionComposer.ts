import { useEffect, useCallback, useMemo, useState, type RefObject, type ChangeEvent, type KeyboardEvent } from 'react';
import { useComposerStore } from '../../stores/composerStore';
import { useSpaceStore } from '../../stores/spaceStore';
import {
  filterMentionCandidates,
  useChannelMentionCandidates,
  useChannelUserResolver,
  type ChannelUser,
} from '../../utils/channelUser';
import { spaceMemberName } from '../../utils/identity';
import { composerMentions, EmojiPlaceholders, mentionInsertion, type ComposerMentions } from './composerMentions';

import { useEmojiStore } from '../../stores/emojiStore';
import { emojiTrigger, exactEmoji, emojiMatches, type EmojiCandidate } from './composerEmojis';
import { loadEmojiData, getLoadedEmojiData } from '../../utils/emojiData';

interface MentionState {
  query: string;
  /** Draft offset of the typed `@`. */
  startIndex: number;
  selectedIndex: number;
}

interface Options {
  channelId: string;
  draftText: string;
  textareaRef: RefObject<HTMLTextAreaElement>;
}

/**
 * The composer's mention handling: the picker's state and keys, and the map
 * between the stored draft (wire `<@id>` and `<@&id>` tokens) and the text the
 * textarea shows (`@name`). The draft stays in wire form; every other composer feature
 * works on it and converts textarea offsets with `mentionModel`.
 */
export function useMentionComposer({ channelId, draftText, textareaRef }: Options) {
  const [mentionState, setMentionState] = useState<MentionState | null>(null);
  const [emojiState, setEmojiState] = useState<MentionState | null>(null);
  const [emojiData, setEmojiData] = useState(getLoadedEmojiData);
  const spaces = useSpaceStore(s => s.spaces);
  const bySpace = useEmojiStore(s => s.emojisBySpace);
  const emojis = useMemo(() => spaces.flatMap(space => (bySpace[space.id] ?? []).map(emoji => ({ ...emoji, spaceName: space.name }))), [spaces, bySpace]);
  useEffect(() => {
    if (!emojiState || emojiData) return;
    let active = true;
    void loadEmojiData().then(data => { if (active) setEmojiData(data); }).catch(() => undefined);
    return () => { active = false; };
  }, [emojiState, emojiData]);
  const setDraft = useComposerStore((s) => s.setDraft);
  const mentionCandidates = useChannelMentionCandidates(channelId);
  // Labels come from the channel's people, as the sent message's badges do,
  // so a DM shows its own members (the signed-in user included) and never the
  // roster of the space loaded last.
  const resolveUser = useChannelUserResolver(channelId);
  // Role labels come from the channel's own space, as MassMentionBadge
  // resolves them in the sent message; a DM has none.
  const spaceId = useSpaceStore((s) => s.channelToSpaceMap.get(channelId));
  const roles = useSpaceStore((s) => s.roles);
  const [placeholders] = useState(() => new EmojiPlaceholders());
  const modelFor = useCallback(
    (value: string): ComposerMentions =>
      composerMentions(
        value,
        (userId) => {
          const found = resolveUser(userId);
          // The name the sent message's MentionBadge shows: the space
          // nickname where there is one.
          return found ? spaceMemberName(found.member, found.user) : null;
        },
        (roleId) => {
          const role = spaceId === undefined ? undefined : roles.find((r) => r.id === roleId && r.spaceId === spaceId);
          return role ? role.name.replace(/^@/, '') : null;
        },
        true, placeholders,
      ),
    [resolveUser, spaceId, roles, placeholders],
  );
  const mentionModel = useMemo(() => modelFor(draftText), [modelFor, draftText]);
  // The popover's rows; keyboard navigation indexes the same list.
  const mentionMatches = useMemo(
    () => (mentionState ? filterMentionCandidates(mentionCandidates, mentionState.query) : []),
    [mentionCandidates, mentionState],
  );

  const selectMention = useCallback(
    (candidate: ChannelUser) => {
      if (!mentionState) return;
      const textarea = textareaRef.current;
      const cursorPos = textarea ? mentionModel.toWire(textarea.selectionStart, true) : draftText.length;
      const before = draftText.slice(0, mentionState.startIndex);
      const after = draftText.slice(cursorPos);
      const insertion = mentionInsertion(candidate.userId);
      const newContent = before + insertion + after;
      setDraft(channelId, newContent);
      setMentionState(null);

      // Restore cursor position after React re-renders
      const newCursorPos = modelFor(newContent).toDisplay(before.length + insertion.length);
      requestAnimationFrame(() => {
        if (textarea) {
          textarea.focus();
          textarea.selectionStart = newCursorPos;
          textarea.selectionEnd = newCursorPos;
        }
      });
    },
    [mentionState, draftText, setDraft, channelId, mentionModel, modelFor, textareaRef],
  );

  const emojiCandidates = useMemo(() => emojiState ? emojiMatches(emojis, emojiState.query, emojiData, spaceId) : [], [emojiState, emojis, emojiData, spaceId]);
  const selectEmoji = (candidate: EmojiCandidate) => {
    if (!emojiState) return;
    const textarea = textareaRef.current;
    const cursor = textarea ? mentionModel.toWire(textarea.selectionStart, true) : draftText.length;
    const trigger = emojiTrigger(draftText, cursor);
    if (!trigger || trigger.startIndex !== emojiState.startIndex || trigger.closed) { setEmojiState(null); return; }
    const value = draftText.slice(0, trigger.startIndex) + candidate.insertion + draftText.slice(cursor);
    setDraft(channelId, value);
    setEmojiState(null);
    const caret = modelFor(value).toDisplay(trigger.startIndex + candidate.insertion.length);
    requestAnimationFrame(() => { textarea?.focus(); textarea?.setSelectionRange(caret, caret); });
  };
  const handleMentionKey = (e: KeyboardEvent): boolean => {
    if (emojiState) {
      if (e.key === 'Escape') { e.preventDefault(); setEmojiState(null); return true; }
      if (emojiCandidates.length) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          setEmojiState({ ...emojiState, selectedIndex: Math.max(0, Math.min(emojiCandidates.length - 1, emojiState.selectedIndex + (e.key === 'ArrowDown' ? 1 : -1))) });
          return true;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          selectEmoji(emojiCandidates[Math.min(emojiState.selectedIndex, emojiCandidates.length - 1)]!);
          return true;
        }
      }
    }
    // Mention popover keyboard navigation
    if (mentionState && mentionMatches.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionState((prev) =>
          prev ? { ...prev, selectedIndex: Math.min(prev.selectedIndex + 1, mentionMatches.length - 1) } : null,
        );
        return true;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionState((prev) =>
          prev ? { ...prev, selectedIndex: Math.max(prev.selectedIndex - 1, 0) } : null,
        );
        return true;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const selected = mentionMatches[mentionState.selectedIndex];
        if (selected) selectMention(selected);
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionState(null);
        return true;
      }
    }

    return false;
  };

  /** The textarea changed: store the draft it now means and open or close the picker. */
  const updateMention = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    let { value, wireCursor } = mentionModel.update(e.target.value, e.target.selectionStart, (e.nativeEvent as InputEvent).inputType);
    const trigger = emojiTrigger(value, wireCursor);
    if (trigger?.closed && !(e.nativeEvent as InputEvent).isComposing) {
      const exact = exactEmoji(emojis, trigger.query, spaceId);
      if (exact) {
        value = value.slice(0, trigger.startIndex) + exact.token + value.slice(wireCursor);
        wireCursor = trigger.startIndex + exact.token.length;
      }
    }
    setEmojiState(trigger && !trigger.closed ? { query: trigger.query, startIndex: trigger.startIndex, selectedIndex: 0 } : null);
    const shown = modelFor(value);
    // When the edit touched a mention, the whole token went and the shown text
    // is not what the textarea holds. React then writes the new text and the
    // browser puts the caret at the end; put it back at the edit. An ordinary
    // edit leaves the caret alone, so the keyboard's own state is not reset,
    // and a running IME composition is never interrupted.
    if (shown.text !== e.target.value && !(e.nativeEvent as InputEvent).isComposing) {
      const caret = shown.toDisplay(wireCursor);
      requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caret, caret));
    }
    setDraft(channelId, value);

    // Detect @mention trigger
    const textBeforeCursor = value.slice(0, wireCursor);
    const mentionMatch = textBeforeCursor.match(/@([^\s<]*)$/);

    if (mentionMatch) {
      const atIndex = wireCursor - mentionMatch[0].length;
      // Only trigger at word boundary: start of input, after space, or after newline
      const charBefore = atIndex > 0 ? value[atIndex - 1] : undefined;
      if (charBefore === undefined || charBefore === ' ' || charBefore === '\n') {
        setMentionState({
          query: mentionMatch[1] ?? '',
          startIndex: atIndex,
          selectedIndex: 0,
        });
      } else {
        setMentionState(null);
      }
    } else {
      setMentionState(null);
    }
  };

  return { emojiState, setEmojiState, emojiCandidates, selectEmoji, mentionState, setMentionState, mentionMatches, mentionModel, modelFor, selectMention, handleMentionKey, updateMention };
}
