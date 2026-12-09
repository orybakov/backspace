import { describe, expect, it } from 'vitest';
import { EMOJI_PLACEHOLDER, EmojiPlaceholders, appendMention, composerMentions, mentionInsertion } from './composerMentions';

// Two people with the same shown name, as two members of one space can be.
const names = new Map([['123', 'Alice'], ['456', 'Alice']]);
const model = (value: string) => composerMentions(value, (userId) => names.get(userId) ?? null);

describe('composer mention display and wire offsets', () => {
  it('shows a known token by name and keeps the id out of the text', () => {
    expect(model('Hi <@123> there').text).toBe('Hi @Alice there');
  });
  it('preserves separate IDs for identically named members', () => {
    const result = model('<@123> <@456>');
    expect(result.update('@Alice @Alice!').value).toBe('<@123> <@456>!');
  });
  it('maps cursor offsets before and after a mention', () => {
    const result = model('Hi <@123> !');
    expect(result.toWire(10)).toBe(10);
    expect(result.toDisplay(9)).toBe(9);
    expect(result.toWire(6)).toBe(3);
    expect(result.toWire(6, true)).toBe(9);
  });
  it('deletes a whole selected token with backspace rather than corrupting its ID', () => {
    expect(model('<@123> ').update('@Alic ', 5)).toEqual({ value: ' ', wireCursor: 0 });
    expect(model('<@123> ').update('Alice ', 0)).toEqual({ value: ' ', wireCursor: 0 });
  });
  it('replaces the whole token when a character is typed inside a shown mention', () => {
    expect(model('<@123> hi').update('@Alxice hi', 4)).toEqual({ value: 'x hi', wireCursor: 1 });
  });
  it('edits ordinary text and preserves mentions around the edit', () => {
    expect(model('Hi <@123>!').update('Hey @Alice!', 3).value).toBe('Hey <@123>!');
    expect(model('<@123> hello').update('@Alice hello!', 13).value).toBe('<@123> hello!');
  });
  it('replaces a selection across mentions and supports emoji insertion', () => {
    expect(model('a <@123> b').replace({ start: 2, end: 8, text: '😀' })).toEqual({ value: 'a 😀 b', wireCursor: 4 });
  });
  it('does not turn pasted display names into implicit mentions', () => {
    expect(model('').update('@Alice').value).toBe('@Alice');
  });
  it('keeps code and unknown tokens literal', () => {
    const value = '\x60<@123>\x60 <@unknown>';
    expect(model(value).text).toBe(value);
    expect(model(value).parts.every((p) => !p.mention)).toBe(true);
  });
  it('shows role tokens by name and paints @everyone and @here, as the sent message does', () => {
    const roles = new Map([['r1', 'Mods']]);
    const withRoles = (value: string) => composerMentions(value, (userId) => names.get(userId) ?? null, (roleId) => roles.get(roleId) ?? null);
    const result = withRoles('<@&r1> @everyone @here <@&gone>');
    expect(result.text).toBe('@Mods @everyone @here <@&gone>');
    expect(result.parts.filter((p) => p.painted).map((p) => p.text)).toEqual(['@Mods', '@everyone', '@here']);
    // A role is one unit like a user; @everyone stays text to edit.
    expect(result.parts.filter((p) => p.mention).map((p) => p.text)).toEqual(['@Mods']);
    expect(result.update('@Mods @every @here <@&gone>', 12).value).toBe('<@&r1> @every @here <@&gone>');
    expect(result.update('@Mod @everyone @here <@&gone>', 4).value).toBe(' @everyone @here <@&gone>');
  });
  it('paints nothing inside code, and no role without a role resolver', () => {
    const value = '\x60@everyone <@&r1>\x60 <@&r1>';
    expect(model(value).text).toBe(value);
    expect(model(value).parts.every((p) => !p.painted)).toBe(true);
  });
  it('maps a draft offset inside a token to the shown mention start', () => {
    const result = model('Hi <@123> !');
    expect(result.toDisplay(5)).toBe(3);
    expect(result.toDisplay(result.text.length + 10)).toBe(result.text.length);
  });
});

describe('adding a mention to the end of a draft', () => {
  it('writes the token and a space after it', () => {
    expect(mentionInsertion('123')).toBe('<@123> ');
    expect(appendMention('', '123')).toBe('<@123> ');
  });
  it('puts a space between the draft and the token when the draft ends in text', () => {
    expect(appendMention('hi', '123')).toBe('hi <@123> ');
    expect(appendMention('hi <@456>', '123')).toBe('hi <@456> <@123> ');
  });
  it('adds no second space after whitespace the draft ends with', () => {
    expect(appendMention('hi ', '123')).toBe('hi <@123> ');
    expect(appendMention('hi\n', '123')).toBe('hi\n<@123> ');
  });
});

it('maps custom emoji insertion and editing to wire text', () => {
  const token = `<:party:https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp>`;
  const inserted = model('hi ').replace({ start: 3, end: 3, text: token });
  expect(inserted.value).toBe('hi ' + token);
  expect(model(inserted.value).text).toBe('hi :party:');
  const edited = composerMentions(inserted.value, () => null, () => null, true);
  expect(edited.text).toBe('hi ' + EMOJI_PLACEHOLDER);
  expect(edited.parts[1]!.emoji).toEqual({ name: 'party', url: `https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp` });
  expect(edited.toDisplay(inserted.wireCursor)).toBe(4);
  expect(edited.update('hi ' + EMOJI_PLACEHOLDER + '!').value).toBe('hi ' + token + '!');
  expect(edited.update('hi ', 3).value).toBe('hi ');
  expect(edited.copyText(1, 5)).toBe('i ' + token);
  expect(model(':party:').text).toBe(':party:');
});

it('keeps literal emoji tokens editable in code and after odd backslashes', () => {
  const token = `<:party:https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp>`;
  for (const value of [`\`${token}\``, `~~~\n${token}\n~~~`, `\`\`\`\n${token}`, `\\${token}`]) {
    const draft = composerMentions(value, () => null);
    expect(draft.text).toBe(value);
    const offset = value.indexOf(token) + 3;
    expect(draft.toWire(offset)).toBe(offset);
    expect(draft.replace({ start: offset, end: offset + 1, text: 'X' }).value).toBe(value.slice(0, offset) + 'X' + value.slice(offset + 1));
  }
  for (const prefix of ['', '\\` ', '` ', '\\\\']) {
    expect(composerMentions(prefix + token, () => null).text).toBe(prefix + ':party:');
    expect(composerMentions(prefix + token, () => null, () => null, true).text).toBe(prefix + EMOJI_PLACEHOLDER);
  }
});


describe('persistent custom emoji placeholders', () => {
  const a = `<:alpha:https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp>`;
  const b = `<:beta:https://chat.test/api/emojis/assets/${'b'.repeat(64)}.webp>`;
  const setup = () => {
    const table = new EmojiPlaceholders();
    return (value: string) => composerMentions(value, () => null, () => null, true, table);
  };
  it('distinguishes adjacent tokens and deletes either boundary', () => {
    const build = setup();
    const draft = build(a + b);
    const [x, y] = draft.text;
    expect(x).not.toBe(y);
    expect(draft.update(y!, 0).value).toBe(b);
    expect(draft.update(x!, 1).value).toBe(a);
    expect(draft.copyText(0, 2)).toBe(a + b);
    expect(draft.update('🙂').value).toBe('🙂');
  });
  it.each(['🙂', '😀'])('replaces a token with %s', emoji => {
    expect(setup()(a).update(emoji).value).toBe(emoji);
  });
  it('does not split surrogate pairs or confuse ordinary smileys', () => {
    const build = setup();
    expect(build('🙂').update('😀').value).toBe('😀');
    expect(build(a + '🙂').update('🙂').value).toBe('🙂');
    expect(build('🙂' + a).update('🙂').value).toBe('🙂');
  });
  it('restores deleted tokens on undo and supports wire paste', () => {
    const build = setup();
    const display = build(a + b).text;
    const empty = build(build(a + b).update('').value);
    expect(empty.update(display, display.length, 'historyUndo').value).toBe(a + b);
    expect(build(empty.update(a).value).text).toBe(display[0]);
    expect(build(a + b).update('').value).toBe('');
  });
  it.each([undefined, 'insertText', 'insertFromPaste', 'insertFromDrop', 'insertReplacementText'])('keeps a historical glyph literal on %s', inputType => {
    const build = setup();
    const draft = build(a);
    const empty = build(draft.update('').value);
    expect(empty.update(draft.text, 1, inputType).value).toBe(draft.text);
    expect(build(draft.text + a).text[1]).not.toBe(draft.text);
  });
  it.each([1, 2])('keeps an active glyph literal at caret %s and remaps the token', cursor => {
    const build = setup();
    const draft = build(a);
    const glyph = draft.text;
    const change = draft.update(glyph + glyph, cursor, 'insertFromPaste');
    expect(change.value).toBe(cursor === 1 ? glyph + a : a + glyph);
    const shown = build(change.value);
    expect(shown.text[cursor - 1]).toBe(glyph);
    expect(shown.text[0]).not.toBe(shown.text[1]);
    expect(shown.copyText(0, 2)).toBe(change.value);
    expect(shown.toDisplay(change.wireCursor)).toBe(cursor);
  });
  it('reserves literal PUA characters', () => {
    const build = setup();
    const draft = build('\uE000' + a);
    expect(draft.text[0]).toBe('\uE000');
    expect(draft.text[1]).not.toBe('\uE000');
    expect(draft.update('\uE000').value).toBe('\uE000');
  });
});
