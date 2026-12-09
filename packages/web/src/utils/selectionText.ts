import type { ClipboardEvent } from 'react';

function selectedFragments(selection: Selection | null): DocumentFragment[] {
  return Array.from({ length: selection?.rangeCount ?? 0 }, (_, i) => selection!.getRangeAt(i).cloneContents());
}

export function selectionToPlainText(selection: Selection | null): string {
  return selectedFragments(selection).map(fragment => {
    for (const img of fragment.querySelectorAll('img[data-emoji-text]')) img.replaceWith(img.getAttribute('data-emoji-text') ?? '');
    let text = '';
    let boundary = false;
    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (boundary && text && !text.endsWith('\n')) text += '\n';
        boundary = false;
        text += node.textContent ?? '';
        return;
      }
      if (node instanceof Element && node.tagName === 'BR') { text += '\n'; boundary = false; return; }
      const block = node instanceof Element && /^(DIV|P|LI|UL|OL|BLOCKQUOTE|PRE|H[1-6]|TR|SECTION|ARTICLE)$/.test(node.tagName);
      if (block) boundary = true;
      node.childNodes.forEach(visit);
      if (block) boundary = true;
    };
    visit(fragment);
    return text;
  }).join('\n');
}

export function copyEmojiSelection(event: ClipboardEvent): void {
  if (event.defaultPrevented) return;
  const selection = window.getSelection();
  if (!selectedFragments(selection).some(fragment => fragment.querySelector('img[data-emoji-text]'))) return;
  event.clipboardData.setData('text/plain', selectionToPlainText(selection));
  event.preventDefault();
}
