import { parseCustomEmojiTokens } from '@backspace/shared/src/emojis';
import { markdownCodeRanges, isMarkdownCode, isEscaped } from '../../utils/markdownCodeRanges';
import { splitMentions } from '../../utils/mentionTokens';

/** First available placeholder; each distinct token gets its own BMP glyph. */
export const EMOJI_PLACEHOLDER = '\uE000';

/** Retain assignments for the lifetime of the textarea, including undo history. */
export class EmojiPlaceholders {
  private readonly tokens = new Map<string, string>();
  private readonly glyphs = new Map<string, string>();
  private readonly reserved = new Set<string>();
  private next = 0xe000;

  reserve(value: string) {
    for (const glyph of value) {
      if (glyph < '\uE000' || glyph > '\uF8FF') continue;
      this.reserved.add(glyph);
      const token = this.glyphs.get(glyph);
      if (token !== undefined) {
        // Literal text wins over any previous assignment, including historical glyphs.
        this.glyphs.delete(glyph);
        this.tokens.delete(token);
      }
    }
  }

  glyph(token: string): string | undefined {
    const existing = this.tokens.get(token);
    if (existing) return existing;
    while (this.next <= 0xf8ff) {
      const glyph = String.fromCharCode(this.next++);
      if (this.reserved.has(glyph)) continue;
      this.tokens.set(token, glyph);
      this.glyphs.set(glyph, token);
      return glyph;
    }
  }

  decode(text: string): string {
    return Array.from(text, glyph => this.glyphs.get(glyph) ?? glyph).join('');
  }
}

/** One run of the draft, as stored (`wire`) and as shown (`text`), with where each starts. */
interface ComposerPart {
  wire: string;
  text: string;
  /**
   * A `<@id>` or `<@&id>` token shown by name: one unit for the caret and for
   * edits. Unknown ids are shown as written and are not mentions here.
   */
  mention: boolean;
  /** Painted as a mention: a `mention` part, or `@everyone` / `@here`, which stay ordinary text to edit. */
  painted: boolean;
  /** A custom emoji, shown as one placeholder glyph the mirror covers with its image. */
  emoji?: { name: string; url: string };
  start: number;
  wireStart: number;
}

/**
 * The composer's draft as the textarea shows it, and the offset maps between
 * that text and the stored draft.
 *
 * The draft keeps the wire format: a mention is a `<@id>` or `<@&id>` token,
 * cut out by the shared scan (`utils/mentionTokens.ts`), so a token inside
 * code stays text here just as it does in the sent message. A token whose id
 * `nameOf` (a user) or `roleNameOf` (a role) knows is shown as `@name`; any
 * other token is shown as written. `@everyone` and `@here` are painted where
 * the sent message shows them as mentions.
 *
 * @param nameOf The shown name of the user a token's id names in this channel,
 *   or null when the channel does not know the id.
 * @param roleNameOf The shown name of the role a token's id names in the
 *   channel's space, or null when there is none (a DM, an unknown id).
 * @param emojiImages Show each custom emoji as `EMOJI_PLACEHOLDER` for a
 *   mirror to paint (`MentionTextarea`); otherwise as `:name:`.
 */
export function composerMentions(
  value: string,
  nameOf: (userId: string) => string | null,
  roleNameOf: (roleId: string) => string | null = () => null,
  emojiImages = false,
  placeholders = new EmojiPlaceholders(),
) {
  if (emojiImages) placeholders.reserve(value);
  const parts: ComposerPart[] = [];
  let wireEnd = 0;
  let displayEnd = 0;
  const append = (wire: string, text: string, mention: boolean, painted = mention, emoji?: ComposerPart['emoji']): void => {
    parts.push({ wire, text, mention, painted, emoji, start: displayEnd, wireStart: wireEnd });
    wireEnd += wire.length;
    displayEnd += text.length;
  };
  const codeRanges = markdownCodeRanges(value);
  for (const part of splitMentions(value)) {
    if (part.kind === 'text') {
      for (const emoji of parseCustomEmojiTokens(part.text)) {
        if (emoji.type === 'emoji') {
          const literal = isMarkdownCode(codeRanges, wireEnd) || isEscaped(value, wireEnd);
          if (literal) append(emoji.raw, emoji.raw, false);
          else if (!emojiImages) append(emoji.raw, `:${emoji.name}:`, true, false);
          else {
            const glyph = placeholders.glyph(emoji.raw);
            if (glyph) append(emoji.raw, glyph, true, false, { name: emoji.name, url: emoji.url });
            else append(emoji.raw, `:${emoji.name}:`, true, false);
          }
        }
        else append(emoji.text, emoji.text, false);
      }
      continue;
    }
    if (part.kind === 'everyone') {
      append(part.token, part.token, false, true);
      continue;
    }
    const name = part.kind === 'user' ? nameOf(part.userId) : roleNameOf(part.roleId);
    if (name === null) append(part.token, part.token, false);
    else append(part.token, '@' + name, true);
  }
  const text = parts.map((p) => p.text).join('');

  /**
   * The draft offset of shown offset `position`. A position inside a shown
   * mention maps to the token's start, or with `end` to its end, so a range
   * that touches a mention covers the whole token.
   */
  const toWire = (position: number, end = false): number => {
    const part = parts.find((p) => position >= p.start && position < p.start + p.text.length);
    if (!part) return value.length;
    const offset = position - part.start;
    if (!part.mention || offset === 0) return part.wireStart + offset;
    return end ? part.wireStart + part.wire.length : part.wireStart;
  };

  /** The shown offset of draft offset `position`; inside a token, the shown mention's start. */
  const toDisplay = (position: number): number => {
    const part = parts.find((p) => position >= p.wireStart && position < p.wireStart + p.wire.length);
    if (!part) return text.length;
    return part.start + (part.mention ? 0 : position - part.wireStart);
  };

  /**
   * The draft after shown range `start..end` is replaced by `text`. A range
   * that touches a mention replaces its whole token, so an edit never leaves
   * part of an id behind. `wireCursor` is the draft offset just after the
   * inserted text.
   */
  const replace = (change: { start: number; end: number; text: string }): { value: string; wireCursor: number } => {
    const start = toWire(change.start);
    const end = toWire(change.end, true);
    return { value: value.slice(0, start) + change.text + value.slice(end), wireCursor: start + change.text.length };
  };

  /**
   * The draft after the textarea's text became `next` with the caret at
   * `cursor`. The edit is the span between the common prefix (never past the
   * caret) and the common suffix, so typing, deleting, pasting and replacing a
   * selection all come down to one `replace`.
   */
  const update = (next: string, cursor = next.length, inputType?: string): { value: string; wireCursor: number } => {
    const history = inputType === 'historyUndo' || inputType === 'historyRedo';
    // An insertion of an identical adjacent glyph must not be mistaken for
    // the existing token before the caret.
    const prefixLimit = history ? cursor : cursor - Math.max(0, next.length - text.length);
    const before = Array.from(text);
    const after = Array.from(next);
    let prefix = 0;
    let start = 0;
    while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]
        && start + before[prefix]!.length <= prefixLimit) {
      start += before[prefix++]!.length;
    }
    let end = before.length;
    let nextEnd = after.length;
    while (end > prefix && nextEnd > prefix && before[end - 1] === after[nextEnd - 1]) {
      end--;
      nextEnd--;
    }
    const inserted = after.slice(prefix, nextEnd).join('');
    const change = replace({ start, end: before.slice(0, end).join('').length,
      text: emojiImages && history ? placeholders.decode(inserted) : inserted });
    // History operations can restore a caret away from the changed span.
    if (emojiImages && history && !parts.some(p => p.mention && !p.emoji)) {
      change.wireCursor = placeholders.decode(next.slice(0, cursor)).length;
    }
    return change;
  };

  /** Shown range `start..end` as copied: each custom emoji as its token, so pasting it back restores the emoji. */
  const copyText = (start: number, end: number): string => parts.map((p) => {
    const from = Math.max(start, p.start) - p.start;
    const to = Math.min(end, p.start + p.text.length) - p.start;
    if (to <= from) return '';
    return p.emoji ? p.wire : p.text.slice(from, to);
  }).join('');

  return { parts, text, toWire, toDisplay, replace, update, copyText };
}

export type ComposerMentions = ReturnType<typeof composerMentions>;

/**
 * What the composer writes into the draft for a mention of `userId`: the wire
 * token and the space that ends it. `userId` is the user's id on the channel's
 * origin, the id the channel's people carry (`utils/channelUser`). The picker
 * and the author menu both insert this text.
 */
export function mentionInsertion(userId: string): string {
  return `<@${userId}> `;
}

/**
 * The draft with a mention of `userId` added at its end. A draft that ends in
 * text gets a space first, so the token never runs into the word before it.
 */
export function appendMention(draft: string, userId: string): string {
  const separator = draft.length > 0 && !/\s$/.test(draft) ? ' ' : '';
  return draft + separator + mentionInsertion(userId);
}
