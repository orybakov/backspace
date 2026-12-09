import { useLayoutEffect, useRef, type ClipboardEvent, type RefObject, type TextareaHTMLAttributes } from 'react';
import type { ComposerMentions } from './composerMentions';

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  model: ComposerMentions;
  textareaRef: RefObject<HTMLTextAreaElement>;
  mentionAnchorRef: RefObject<HTMLSpanElement>;
  mentionStart?: number;
}

/** Copies custom emojis as their tokens instead of the placeholder glyph the textarea holds. */
function copyDraft(event: ClipboardEvent<HTMLTextAreaElement>, model: ComposerMentions, cut: boolean) {
  const { selectionStart: start, selectionEnd: end } = event.currentTarget;
  if (start === end || !model.parts.some(p => p.emoji && p.start < end && p.start + p.text.length > start)) return;
  event.preventDefault();
  event.clipboardData.setData('text/plain', model.copyText(start, end));
  if (cut) document.execCommand('delete');
}

/** A native textarea retains IME, selection and paste behavior; its mirror paints mentions. */
export function MentionTextarea({ model, textareaRef, mentionAnchorRef, mentionStart, ...props }: Props) {
  const mirrorRef = useRef<HTMLDivElement>(null);
  const anchor = mentionStart === undefined ? -1 : model.toDisplay(mentionStart);
  const marker = (
    <span ref={mentionAnchorRef} className="inline-block w-0 h-[1.375rem] align-bottom" />
  );
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    const mirror = mirrorRef.current;
    if (!textarea || !mirror) return;
    // Match native input metrics, including iOS's 16px font rule and scrollbar width.
    const sync = () => {
      const style = getComputedStyle(textarea);
      mirror.style.font = style.font;
      mirror.style.fontSize = style.fontSize;
      mirror.style.lineHeight = style.lineHeight;
      mirror.style.letterSpacing = style.letterSpacing;
      mirror.style.padding = style.padding;
      mirror.style.width = textarea.clientWidth + 'px';
      mirror.style.transform = 'translateY(-' + textarea.scrollTop + 'px)';
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [textareaRef, model.text]);
  return <div className="relative flex-1 min-w-0">
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
      <div ref={mirrorRef} className="py-[10px] px-1 text-[15px] leading-[1.375rem] text-txt-primary whitespace-pre-wrap break-words">
        {model.parts.map((part, index) => {
          const offset = anchor - part.start;
          const content = offset >= 0 && offset < part.text.length
            ? <>{part.text.slice(0, offset)}{marker}{part.text.slice(offset)}</> : part.text;
          if (part.emoji) {
            return <span key={index} className="relative text-transparent">{content}
              <img src={part.emoji.url} alt="" draggable={false} referrerPolicy="no-referrer"
                className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-[1.375em] object-contain" />
            </span>;
          }
          return <span key={index} className={part.painted ? 'rounded bg-accent-primary/15 text-accent-primary' : undefined}>{content}</span>;
        })}
        {'\u200b'}
      </div>
    </div>
    {/* The mirror paints the text; the textarea keeps only its caret,
        selection and placeholder. */}
    <textarea {...props} ref={textareaRef} value={model.text}
      onCopy={event => { copyDraft(event, model, false); props.onCopy?.(event); }}
      onCut={event => { copyDraft(event, model, true); props.onCut?.(event); }}
      className={`${props.className ?? ''} text-transparent caret-txt-primary`}
      onScroll={event => {
        if (mirrorRef.current) mirrorRef.current.style.transform = 'translateY(-' + event.currentTarget.scrollTop + 'px)';
        props.onScroll?.(event);
      }} />
  </div>;
}
