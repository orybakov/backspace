import { useTranslation } from 'react-i18next';
import { StickerPicker } from './StickerPicker';
import { useState } from 'react';
import { ExpressionPicker } from './expressionPicker/ExpressionPicker';

interface EmojiPickerProps {
  onEmojiSelect: (emoji: { native: string }, keepOpen?: boolean) => void;
  onClose?: () => void;
  /**
   * Mobile rendering: stretch the picker to fill its container width
   * (the parent bottom-sheet provides the viewport-wide bounds), use
   * larger touch targets, and let the picker's own scroll area expand
   * to consume the available height of the sheet.
   */
  mobile?: boolean;
  stickers?: boolean;
}

function HeartIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

export function EmojiPicker({ onEmojiSelect, mobile = false, stickers = true, onClose }: EmojiPickerProps) {
  const { t } = useTranslation('chat');
  const [showStickers, setShowStickers] = useState(false);
  const wrapperClass = mobile ? 'flex flex-col flex-1 min-h-0 w-full overflow-hidden' : 'flex flex-col w-[480px] h-[440px] max-w-[calc(100*var(--app-vw)-16px)] max-h-[calc(100*var(--app-dvh)-24px)] min-h-0';

  return (
    <div onKeyDown={e => e.stopPropagation()} className={wrapperClass}>
      {stickers && (
        <div className="flex shrink-0 items-center gap-1 px-2 pt-2 pb-1">
          <button
            type="button"
            aria-pressed={!showStickers}
            onClick={() => setShowStickers(false)}
            className={`rounded-md px-3 py-1 text-[13px] font-medium transition-colors ${
              !showStickers
                ? 'bg-interactive-selected text-txt-primary'
                : 'text-txt-tertiary hover:bg-interactive-hover hover:text-txt-secondary'
            }`}
          >
            {t('composer.emoji')}
          </button>
          <button
            type="button"
            aria-pressed={showStickers}
            aria-label={t('stickers.title')}
            title={t('stickers.title')}
            onClick={() => setShowStickers(true)}
            className={`flex items-center justify-center rounded-md px-2.5 py-1 font-medium transition-colors ${
              showStickers
                ? 'bg-interactive-selected text-txt-primary'
                : 'text-txt-tertiary hover:bg-interactive-hover hover:text-txt-secondary'
            }`}
          >
            <HeartIcon className="w-4 h-4" />
          </button>
        </div>
      )}
      {stickers && showStickers ? <StickerPicker mobile={mobile} onSelect={token => onEmojiSelect({ native: token })} /> : <ExpressionPicker mobile={mobile} onClose={onClose} onSelect={(value, keepOpen) => keepOpen ? onEmojiSelect({ native: value }, true) : onEmojiSelect({ native: value })} />}
    </div>
  );
}
