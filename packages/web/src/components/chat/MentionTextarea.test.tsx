import { createRef } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MentionTextarea } from './MentionTextarea';
import { composerMentions } from './composerMentions';

it('anchors the popup at the typed @ after a displayed mention and mirrors native scrolling', () => {
  const textareaRef = createRef<HTMLTextAreaElement>();
  const mentionAnchorRef = createRef<HTMLSpanElement>();
  const value = '<@long-user-id> hello\n@al';
  const model = composerMentions(value, (userId) => (userId === 'long-user-id' ? 'alice' : null));
  const { container } = render(<MentionTextarea model={model} textareaRef={textareaRef}
    mentionAnchorRef={mentionAnchorRef} mentionStart={value.lastIndexOf('@')} onChange={vi.fn()} />);
  const anchor = mentionAnchorRef.current!;
  expect(anchor.parentElement?.textContent).toBe(' hello\n@al');
  expect(anchor.previousSibling?.textContent).toBe(' hello\n');
  expect(anchor.nextSibling?.textContent).toBe('@al');
  expect(textareaRef.current?.value).toBe('@alice hello\n@al');
  expect(container.querySelector('.text-accent-primary')).toHaveTextContent('@alice');
  fireEvent.scroll(textareaRef.current!, { target: { scrollTop: 22 } });
  expect(anchor.parentElement?.parentElement?.style.transform).toBe('translateY(-22px)');
});

it('paints a custom emoji as its image and copies it as its token', () => {
  const token = `<:party:https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp>`;
  const textareaRef = createRef<HTMLTextAreaElement>();
  const model = composerMentions('a ' + token, () => null, () => null, true);
  const { container } = render(<MentionTextarea model={model} textareaRef={textareaRef}
    mentionAnchorRef={createRef<HTMLSpanElement>()} onChange={vi.fn()} />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe(`https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp`);
  expect(textareaRef.current?.value).not.toContain(':party:');
  const textarea = textareaRef.current!;
  textarea.setSelectionRange(0, textarea.value.length);
  const setData = vi.fn();
  fireEvent.copy(textarea, { clipboardData: { setData } });
  expect(setData).toHaveBeenCalledWith('text/plain', 'a ' + token);
});
