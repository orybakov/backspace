import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useFloatingPosition } from '../../hooks/useFloatingPosition';
import { EmojiText } from './CustomEmoji';
import type { EmojiCandidate } from './composerEmojis';

export function EmojiAutocomplete({ candidates, selectedIndex, onSelect, anchorRef }: {
  candidates: EmojiCandidate[]; selectedIndex: number; onSelect: (candidate: EmojiCandidate) => void; anchorRef: RefObject<HTMLElement | null>;
}) {
  const floatingRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const { style } = useFloatingPosition(anchorRef, floatingRef, { placement: 'top', align: 'start', offset: 4, enabled: true, followAnchor: true });
  useEffect(() => { selectedRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [selectedIndex]);
  return createPortal(<div ref={floatingRef} style={style} className="glass rounded-lg w-[min(280px,calc(100*var(--app-vw)-16px))] max-h-[320px] overflow-y-auto scrollbar-thin">
    {candidates.map((candidate, i) => <button key={candidate.id} ref={i === selectedIndex ? selectedRef : undefined} type="button" onMouseDown={e => e.preventDefault()} onClick={() => onSelect(candidate)} className={`w-full flex items-center gap-2 px-3 py-2 text-left ${i === selectedIndex ? 'bg-interactive-selected' : 'hover:bg-interactive-hover'}`}>
      <EmojiText text={candidate.token ?? candidate.insertion} /><span>:{candidate.name}:</span><span className="truncate text-xs text-txt-tertiary">{candidate.spaceName}</span>
    </button>)}
  </div>, document.body);
}
