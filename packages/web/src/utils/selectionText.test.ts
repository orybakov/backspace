import { expect, it, vi } from 'vitest';
import { copyEmojiSelection, selectionToPlainText } from './selectionText';
import type { ClipboardEvent } from 'react';

it('preserves selected emoji images and line boundaries and only overrides emoji copies', () => {
  const root = document.createElement('div');
  root.innerHTML = '<p>Hi<img data-emoji-text="👋"><br>there</p><p><img data-emoji-text=":party:">!</p>';
  document.body.append(root);
  const selection = window.getSelection()!;
  const range = document.createRange();
  range.selectNodeContents(root);
  selection.addRange(range);
  const event = { clipboardData: { setData: vi.fn() }, preventDefault: vi.fn() };
  expect(selectionToPlainText(selection)).toBe('Hi👋\nthere\n:party:!');
  copyEmojiSelection(event as unknown as ClipboardEvent);
  expect(event.clipboardData.setData).toHaveBeenCalledWith('text/plain', 'Hi👋\nthere\n:party:!');
  expect(event.preventDefault).toHaveBeenCalledOnce();
  range.selectNodeContents(root.firstChild!.firstChild!);
  selection.removeAllRanges(); selection.addRange(range);
  copyEmojiSelection(event as unknown as ClipboardEvent);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  selection.removeAllRanges(); root.remove();
});
