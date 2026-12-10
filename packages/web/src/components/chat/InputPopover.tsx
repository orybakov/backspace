import { useTranslation } from 'react-i18next';
import { StickerPicker } from './StickerPicker';
import { layoutRect, layoutPixels } from '../../platform/interfaceScale';
import React, { useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { EmojiPicker } from './EmojiPicker';
import { GifPicker } from './GifPicker';
import { useUIStore } from '../../stores/uiStore';
import { MobilePickerSheet } from './MobilePickerSheet';
import { PickerEscapeScope } from './pickerEscape';

export type InputPopoverTab = 'emoji' | 'gif' | 'sticker';

interface InputPopoverProps {
  activeTab: InputPopoverTab;
  onClose: () => void;
  onEmojiSelect: (emoji: { native: string }, keepOpen?: boolean) => void;
  /** Sends already-hosted media content: a GIF URL or a sticker token. */
  onGifSelect: (content: string) => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  gifEnabled: boolean;
  onTabChange: (tab: InputPopoverTab) => void;
}

interface SharedTabProps {
  activeTab: InputPopoverTab;
  availableTabs: { key: InputPopoverTab; label: string }[];
  onTabChange: (tab: InputPopoverTab) => void;
}

function TabBar({ activeTab, availableTabs, onTabChange, mobile = false }: SharedTabProps & { mobile?: boolean }) {
  if (availableTabs.length <= 1) return null;
  return (
    <div className="flex items-center gap-0.5 px-2 pt-2 pb-1">
      {availableTabs.map((t) => {
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => onTabChange(t.key)}
            title={t.label}
            aria-label={t.label}
            aria-pressed={activeTab === t.key}
            className={`${mobile ? 'min-h-11 flex-1' : ''} flex items-center justify-center rounded-md font-medium transition-colors px-3 py-1 text-[13px] ${
              activeTab === t.key
                ? 'bg-interactive-selected text-txt-primary'
                : 'text-txt-secondary hover:text-txt-primary hover:bg-interactive-hover'
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

interface DesktopPopoverProps extends InputPopoverProps {
  availableTabs: { key: InputPopoverTab; label: string }[];
}

function DesktopPopover({
  activeTab,
  onClose,
  onEmojiSelect,
  onGifSelect,
  anchorRef,
  gifEnabled,
  onTabChange,
  availableTabs,
}: DesktopPopoverProps) {
  const floatingRef = useRef<HTMLDivElement>(null);

  // Position above the anchor
  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const floating = floatingRef.current;
    if (!anchor || !floating) return;

    const anchorRect = layoutRect(anchor.getBoundingClientRect());
    const floatingRect = layoutRect(floating.getBoundingClientRect());
    const vw = layoutPixels(window.innerWidth);
    const vh = layoutPixels(window.innerHeight);

    let left = anchorRect.right - floatingRect.width;
    let top = anchorRect.top - floatingRect.height - 8;

    // Flip below if no room above
    if (top < 8) {
      top = anchorRect.bottom + 8;
    }

    // A short viewport must keep the confirmation footer reachable after flipping.
    top = Math.max(8, Math.min(top, vh - floatingRect.height - 8));
    // Clamp horizontal
    left = Math.max(8, Math.min(left, vw - floatingRect.width - 8));

    floating.style.top = `${top}px`;
    floating.style.left = `${left}px`;
  }, [anchorRef]);

  useEffect(() => {
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [updatePosition, activeTab]);

  // Re-position after the picker renders (it may change height)
  useEffect(() => {
    const frame = requestAnimationFrame(updatePosition);
    return () => cancelAnimationFrame(frame);
  }, [activeTab, updatePosition]);

  // Click outside to close
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const floating = floatingRef.current;
      const anchor = anchorRef.current;
      if (!floating) return;
      if (floating.contains(e.target as Node)) return;
      if (anchor && anchor.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose, anchorRef]);

  return createPortal(
    <div
      ref={floatingRef}
      className="fixed z-[300] animate-slide-up"
      style={{ top: -9999, left: -9999 }}
    >
      <div className={`glass rounded-xl overflow-hidden flex flex-col w-fit ${activeTab === 'sticker' ? 'max-h-[min(500px,calc(100*var(--app-dvh)-24px))]' : activeTab === 'emoji' ? 'h-[440px] max-h-[calc(100*var(--app-dvh)-24px)]' : 'max-h-[435px]'}`}>
        <TabBar activeTab={activeTab} availableTabs={availableTabs} onTabChange={onTabChange} />
        {/* Content */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <PickerEscapeScope onClose={onClose}>
            {activeTab === 'emoji' && <EmojiPicker stickers={false} onEmojiSelect={onEmojiSelect} onClose={onClose} />}
            {activeTab === 'sticker' && <StickerPicker onSelect={onGifSelect} />}
            {activeTab === 'gif' && gifEnabled && <GifPicker onGifSelect={onGifSelect} />}
          </PickerEscapeScope>
        </div>
      </div>
    </div>,
    document.body,
  );
}

interface MobileSheetProps extends InputPopoverProps {
  availableTabs: { key: InputPopoverTab; label: string }[];
}

function MobileSheet({
  activeTab,
  onClose,
  onEmojiSelect,
  onGifSelect,
  gifEnabled,
  onTabChange,
  availableTabs,
}: MobileSheetProps) {
  return (
    <MobilePickerSheet
      onClose={onClose}
      header={<TabBar mobile activeTab={activeTab} availableTabs={availableTabs} onTabChange={onTabChange} />}
    >
      {activeTab === 'emoji' && <EmojiPicker stickers={false} onEmojiSelect={onEmojiSelect} onClose={onClose} mobile />}
      {activeTab === 'sticker' && <StickerPicker onSelect={onGifSelect} mobile />}
      {activeTab === 'gif' && gifEnabled && <GifPicker onGifSelect={onGifSelect} mobile />}
    </MobilePickerSheet>
  );
}

export function InputPopover(props: InputPopoverProps) {
  const { t } = useTranslation('chat');
  const isMobile = useUIStore((s) => s.isMobile);

  const availableTabs: { key: InputPopoverTab; label: string }[] = [
    { key: 'sticker', label: t('stickers.title') },
    { key: 'emoji', label: t('composer.emoji') },
  ];
  if (props.gifEnabled) {
    availableTabs.splice(0, 0, { key: 'gif', label: t('composer.gif') });
  }

  if (isMobile) {
    return <MobileSheet {...props} availableTabs={availableTabs} />;
  }
  return <DesktopPopover {...props} availableTabs={availableTabs} />;
}
