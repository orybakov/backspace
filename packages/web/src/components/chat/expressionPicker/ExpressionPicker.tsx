import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getFrequentEmojis, recordEmojiUse } from '../../../utils/frequentEmojis';
import { usePickerEscapeClaim } from '../pickerEscape';
import { Twemoji } from '../Twemoji';
import { EmojiGrid, EmojiImage } from './EmojiGrid';
import { searchItems, useEmojiSections, type EmojiSection, type PickerItem } from './useEmojiSections';

const paths: Record<string, string> = {
  frequent: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2',
  people: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M8 14q4 5 8 0 M8 9h.1 M16 9h.1',
  nature: 'M3 21Q4 3 21 3Q21 20 3 21 M3 21L17 7',
  foods: 'M12 7Q2 1 3 13T12 21Q22 24 21 13T12 7 M12 7Q12 2 17 2',
  activity: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M5 5l14 14 M5 19L19 5 M2 12h20',
  places: 'M2 19h20L15 5l-5 9-3-4z',
  objects: 'M9 18h6 M10 22h4 M9 15Q1 5 12 2Q23 5 15 15z',
  symbols: 'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
  flags: 'M5 22V3q7-4 14 0v11q-7-4-14 0',
};

function SectionIcon({ section }: { section: EmojiSection }) {
  if (section.kind === 'space') return section.iconUrl ? <img src={section.iconUrl} alt="" loading="lazy" className="h-7 w-7 rounded-full object-cover" /> : <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-primary/20 text-xs text-accent-primary">{section.title.slice(0, 2).toUpperCase()}</span>;
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[section.id] ?? paths.people} /></svg>;
}

export function ExpressionPicker({ onSelect, onClose, mobile = false }: { onSelect: (value: string, keepOpen?: boolean) => void; onClose?: () => void; mobile?: boolean }) {
  const { t } = useTranslation('chat');
  const [frequent] = useState(() => getFrequentEmojis());
  const [tone, setTone] = useState(() => { try { const value = Number(localStorage.getItem('backspace.emojiSkinTone.v1')); return Number.isInteger(value) && value >= 0 && value <= 5 ? value : 0; } catch { return 0; } });
  const [toneMenu, setToneMenu] = useState(false);
  const toneButton = useRef<HTMLButtonElement>(null);
  usePickerEscapeClaim(() => { setToneMenu(false); toneButton.current?.focus(); }, toneMenu);
  const [focused, setFocused] = useState('');
  const hands = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];
  const sections = useEmojiSections(tone, frequent);
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<PickerItem | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [active, setActive] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const refs = useRef(new Map<string, HTMLElement>());
  const [columns, setColumns] = useState(1);
  const size = mobile ? 48 : 40;
  const frame = useRef<number | null>(null);
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const update = () => setColumns(Math.max(1, Math.floor((el.clientWidth - 8) / size)));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [size]);
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  const searching = Boolean(query.trim());
  const results = useMemo(() => searching ? searchItems(sections, query) : [], [sections, query, searching]);
  const title = (section: EmojiSection) => section.kind === 'space' ? section.title : t(`expressionPicker.categories.${section.id as "frequent" | "people" | "nature" | "foods" | "activity" | "places" | "objects" | "symbols" | "flags"}`);
  const select = useCallback((value: string, keepOpen: boolean) => { recordEmojiUse(value); if (keepOpen) onSelect(value, true); else onSelect(value); if (!keepOpen) onClose?.(); }, [onSelect, onClose]);
  const firstSection = sections.find(s => !collapsed.has(s.id) && s.items.length);
  const first = searching ? (results[0] ? `search:${results[0].key}` : '') : firstSection ? `${firstSection.id}:${firstSection.items[0]!.key}` : '';
  const visibleFocus = searching ? results.some(item => `search:${item.key}` === focused) : sections.some(section => !collapsed.has(section.id) && section.items.some(item => `${section.id}:${item.key}` === focused));
  const gridProps = { onSelect: select, onPreview: setPreview, size, focused: visibleFocus ? focused : first, onFocusItem: setFocused };
  return <div className="flex h-full min-h-0 flex-1 flex-col text-txt-primary">
    <div className="picker-search m-2 flex shrink-0 items-center gap-2 rounded-md border border-transparent bg-interactive-hover px-3 py-2 focus-within:border-white/15">
      <svg aria-hidden="true" className="h-4 w-4 text-txt-tertiary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" /></svg>
      <input autoFocus={!mobile} aria-label={t('expressionPicker.search')} placeholder={t('expressionPicker.search')} value={query} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); scroll.current?.querySelector<HTMLButtonElement>('[data-emoji-cell]')?.focus(); } }} onChange={e => { setQuery(e.target.value); setFocused(''); setPreview(null); if (scroll.current) scroll.current.scrollTop = 0; }} className={`min-w-0 flex-1 bg-transparent outline-none ${mobile ? 'text-base' : 'text-sm'}`} />
      <button ref={toneButton} type="button" aria-label={t('expressionPicker.skinTone')} aria-expanded={toneMenu} onClick={() => setToneMenu(v => !v)}><Twemoji emoji={hands[tone]!} size={24} /></button>
    </div>
    {toneMenu && <div className="flex justify-end gap-1 px-2 pb-2">{hands.map((hand, index) => <button key={hand} type="button" aria-label={`${t('expressionPicker.skinTone')} ${index}`} aria-pressed={tone === index} className="rounded p-1 hover:bg-interactive-hover" onClick={() => { setTone(index); setPreview(null); setToneMenu(false); try { localStorage.setItem('backspace.emojiSkinTone.v1', String(index)); } catch { /* storage unavailable */ } }}><Twemoji emoji={hand} size={24} /></button>)}</div>}
    <div className="flex min-h-0 flex-1">
      {!searching && <div className="flex w-12 shrink-0 flex-col items-center gap-1 overflow-y-auto bg-surface-elevated py-1">
        {sections.map((section, index) => <div key={section.id} className="shrink-0">
          {index > 0 && sections[index - 1]?.kind !== section.kind && <div className="mx-2 my-1 border-t border-txt-tertiary/30" />}
          <button type="button" title={title(section)} aria-label={title(section)} aria-pressed={(active || sections[0]?.id) === section.id} className={`flex h-9 w-9 items-center justify-center rounded-md hover:bg-interactive-hover ${(active || sections[0]?.id) === section.id ? 'bg-interactive-selected text-txt-primary' : 'text-txt-tertiary'}`} onClick={() => { setActive(section.id); refs.current.get(section.id)?.scrollIntoView({ block: 'start' }); }}><SectionIcon section={section} /></button>
        </div>)}
      </div>}
      <div data-emoji-scroll ref={scroll} className="min-w-0 flex-1 overflow-y-auto px-1" onScroll={() => {
        if (frame.current !== null) return;
        frame.current = requestAnimationFrame(() => {
        frame.current = null;
        const top = scroll.current?.getBoundingClientRect().top ?? 0;
        let current = sections[0]?.id ?? '';
        for (const section of sections) { if ((refs.current.get(section.id)?.getBoundingClientRect().top ?? Infinity) <= top + 1) current = section.id; }
        setActive(current);
        });
      }}>
        {searching ? results.length ? <EmojiGrid items={results} section="search" {...gridProps} /> : <p className="p-4 text-center text-sm text-txt-tertiary">{t('expressionPicker.empty')}</p> : sections.map(section => <section key={section.id} ref={el => { if (el) refs.current.set(section.id, el); else refs.current.delete(section.id); }} style={{ contentVisibility: 'auto', containIntrinsicSize: `auto ${collapsed.has(section.id) ? 32 : 32 + Math.ceil(section.items.length / columns) * size}px` }}>
          <button type="button" aria-expanded={!collapsed.has(section.id)} className="sticky top-0 z-10 flex h-8 w-full items-center gap-2 bg-surface-elevated px-2 text-xs font-semibold uppercase text-txt-secondary" onClick={() => (setFocused(''), setCollapsed(old => { const next = new Set(old); if (next.has(section.id)) next.delete(section.id); else next.add(section.id); return next; }))}>
            <SectionIcon section={section} /><span className="flex-1 truncate text-left">{title(section)}</span><svg aria-hidden="true" className={`h-4 w-4 ${collapsed.has(section.id) ? '-rotate-90' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {!collapsed.has(section.id) && <EmojiGrid items={section.items} section={section.id} {...gridProps} />}
        </section>)}
      </div>
    </div>
    {!mobile && <div className="flex h-12 shrink-0 items-center gap-3 bg-surface-elevated px-3" aria-live="polite">
      {preview ? <><EmojiImage item={preview} /><div className="min-w-0 text-sm"><div className="truncate">:{preview.name}:</div>{preview.spaceName && <div className="truncate text-xs text-txt-tertiary">{t('expressionPicker.fromSpace', { space: preview.spaceName })}</div>}</div></> : <span className="text-sm text-txt-tertiary">{t('expressionPicker.preview')}</span>}
    </div>}
  </div>;
}
