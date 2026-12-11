import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_PROFILE_STYLE, PROFILE_BACKGROUNDS, PROFILE_FRAMES, NAME_FONTS, NAME_EFFECTS,
  PROFILE_STATUSES, PROFILE_DECORATIONS, type CardStyle, type ProfileStyle, type User,
} from '@backspace/shared';
import { useShopStore } from '../../../stores/shopStore';
import { resolveCosmeticRenderIdentity } from '../../../utils/shopCatalog';
import { Avatar } from '../../ui/Avatar';
import { Username } from '../../ui/Username';
import { profilePresentation, PROFILE_PALETTES } from '../../../utils/profilePresentation';
import { layoutPixels, visualPixels } from '../../../platform/interfaceScale';

const FONT_SAMPLE = 'Aa Яя';
const EFFECT_SAMPLE = 'Aa';

/** Ready-made pairs; any colour is still available through the pickers. */
const CARD_SWATCHES = [
  ['#5865f2', '#1e1f22'], ['#eb459e', '#3b1a5a'], ['#f59e0b', '#7c2d12'], ['#10b981', '#0f2a3d'],
  ['#38bdf8', '#312e81'], ['#f43f5e', '#111827'], ['#a78bfa', '#fde68a'], ['#94a3b8', '#0b0b0f'],
] as const;

interface ProfileStudioProps {
  user: User;
  style: ProfileStyle | null;
  onChange: (style: ProfileStyle | null) => void;
  onReset: () => void;
  /** Own card colours and name style, saved inside cosmetics. */
  card: CardStyle;
  onCardChange: (card: CardStyle) => void;
  bannerSrc: string | null;
  bannerFallback: string;
  avatarSrc: string | null;
  children: ReactNode;
}

export function ProfileStudio({ user, style, onChange, onReset, card, onCardChange, bannerSrc, bannerFallback, avatarSrc, children }: ProfileStudioProps) {
  const { t } = useTranslation('settings');
  useShopStore(s => s.items); // Recompute the presentation when the catalog is refreshed.
  const rootRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const preview = previewRef.current;
    if (!root || !preview) return;
    const measure = () => {
      const height = preview.getBoundingClientRect().height;
      root.style.setProperty('--profile-preview-height', `${Math.ceil(layoutPixels(height))}px`);
      // Do not pin a preview that would consume the usable controls viewport.
      root.dataset.stickyPreview = String(window.innerHeight - height >= visualPixels(240));
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(preview);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const value = style ?? DEFAULT_PROFILE_STYLE;
  const presentation = profilePresentation({ ...user, profileStyle: style, cosmetics: { ...user.cosmetics, cardFrom: undefined, cardTo: undefined, font: undefined, nameFx: undefined, ...card } });
  const name = user.displayName?.trim() || user.username;
  const collectionName = Boolean(resolveCosmeticRenderIdentity('name', user.cosmetics?.name));
  const collectionEffect = Boolean(resolveCosmeticRenderIdentity('effect', user.cosmetics?.effect));
  // The legacy name presets are superseded by the font and effect pickers below.
  const groups = {
    background: PROFILE_BACKGROUNDS, frame: PROFILE_FRAMES,
    status: PROFILE_STATUSES, decoration: PROFILE_DECORATIONS,
  } as const;
  const setCard = (patch: Partial<CardStyle>) => {
    const next: CardStyle = { ...card, ...patch };
    for (const key of Object.keys(next) as (keyof CardStyle)[]) if (next[key] === undefined) delete next[key];
    onCardChange(next);
    // Choosing a font or effect retires the hidden legacy name preset.
    if (('font' in patch || 'nameFx' in patch) && value.name !== 'default') onChange({ ...value, name: 'default' });
  };
  const colors = card.cardFrom && card.cardTo ? [card.cardFrom, card.cardTo] as const : null;
  const sample = (group: keyof typeof groups, id: string): ReactNode => {
    if (group === 'background') {
      const colors = PROFILE_PALETTES[id as keyof typeof PROFILE_PALETTES];
      return <span aria-hidden="true" className="profile-studio-sample" style={{ background: `linear-gradient(130deg, ${colors[0]}, ${colors[1]})` }} />;
    }
    if (group === 'frame') return <span aria-hidden="true" className="relative inline-flex h-8 w-8 rounded-full bg-surface-input"><span className={`profile-avatar-frame profile-frame-${id}`} style={id === 'none' ? { border: 'none' } : {}} /></span>;
    if (group === 'decoration') return <span aria-hidden="true" className={`profile-surface profile-decor-${id} profile-studio-sample`} />;
    return <span aria-hidden="true" className={`profile-surface profile-${group}-${id}`}><span className="profile-custom-status text-lg">•</span></span>;
  };
  return (
    <section ref={rootRef} className="profile-studio" aria-labelledby="profile-studio-heading">
      <div className="profile-studio-toolbar">
        <div>
          <h3 id="profile-studio-heading" className="text-base font-semibold text-txt-primary">{t('profileStudio.title')}</h3>
          <p className="text-xs text-txt-secondary mt-1">{t('profileStudio.hint')}</p>
        </div>
        <button type="button" className="text-xs text-txt-secondary hover:text-txt-primary rounded-lg px-3 py-2 border border-white/10" onClick={onReset}>{t('profileStudio.reset')}</button>
      </div>
      <div className="profile-studio-workbench">
        <div className="profile-studio-controls">
          {(Object.keys(groups) as (keyof typeof groups)[]).map((group) => (
            <fieldset key={group}>
              <legend className="text-xs font-medium text-txt-secondary mb-2">{t(`profileStudio.groups.${group}`)}</legend>
              <div className="profile-studio-choices">
                {groups[group].map((id) => (
                  <button type="button" key={id} className="profile-studio-choice" aria-pressed={value[group] === id}
                    aria-label={t(`profileStudio.options.${id}`)} onClick={() => onChange({ ...value, [group]: id })}>
                    {sample(group, id)}
                    <span className="profile-studio-choice-label text-txt-primary">{t(`profileStudio.options.${id}`)}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset>
            <legend className="text-xs font-medium text-txt-secondary mb-2">{t('profileStudio.groups.cardColors')}</legend>
            {collectionEffect && <p className="text-xs text-txt-tertiary mb-2">{t('profileStudio.cardCollection')}</p>}
            <div className="profile-card-colors">
              {CARD_SWATCHES.map(([from, to]) => (
                <button type="button" key={`${from}${to}`} className="profile-card-swatch" aria-pressed={colors?.[0] === from && colors?.[1] === to}
                  aria-label={t('profileStudio.cardSwatch', { from, to })} style={{ background: `linear-gradient(180deg, ${from}, ${to})` }}
                  onClick={() => setCard({ cardFrom: from, cardTo: to })} />
              ))}
              <label className="profile-card-picker">
                <input type="color" value={colors?.[0] ?? '#5865f2'} aria-label={t('profileStudio.cardFrom')}
                  onChange={(event) => setCard({ cardFrom: event.target.value.toLowerCase(), cardTo: card.cardTo ?? '#1e1f22' })} />
                <span className="text-[11px] text-txt-secondary">{t('profileStudio.cardFrom')}</span>
              </label>
              <label className="profile-card-picker">
                <input type="color" value={colors?.[1] ?? '#1e1f22'} aria-label={t('profileStudio.cardTo')}
                  onChange={(event) => setCard({ cardFrom: card.cardFrom ?? '#5865f2', cardTo: event.target.value.toLowerCase() })} />
                <span className="text-[11px] text-txt-secondary">{t('profileStudio.cardTo')}</span>
              </label>
              {colors && <button type="button" className="text-xs text-txt-secondary hover:text-txt-primary rounded-lg px-3 py-2 border border-white/10"
                onClick={() => setCard({ cardFrom: undefined, cardTo: undefined })}>{t('profileStudio.cardClear')}</button>}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs font-medium text-txt-secondary mb-2">{t('profileStudio.groups.font')}</legend>
            <div className="profile-studio-choices" data-fonts>
              {NAME_FONTS.map((id) => (
                <button type="button" key={id} className="profile-studio-choice" aria-pressed={(card.font ?? 'default') === id}
                  aria-label={t(`profileStudio.fonts.${id}`)} onClick={() => setCard({ font: id === 'default' ? undefined : id })}>
                  <span aria-hidden="true" className={`profile-surface profile-font-${id}`}><span className="profile-name text-xl">{FONT_SAMPLE}</span></span>
                  <span className="profile-studio-choice-label text-txt-primary">{t(`profileStudio.fonts.${id}`)}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs font-medium text-txt-secondary mb-2">{t('profileStudio.groups.nameFx')}</legend>
            {collectionName && !card.nameFx && <p className="text-xs text-txt-tertiary mb-2">{t('profileStudio.nameFxCollection')}</p>}
            <div className="profile-studio-choices">
              {NAME_EFFECTS.map((id) => (
                <button type="button" key={id} className="profile-studio-choice" aria-pressed={(card.nameFx ?? 'none') === id}
                  aria-label={t(`profileStudio.effects.${id}`)} onClick={() => setCard({ nameFx: id === 'none' ? undefined : id })}>
                  <span aria-hidden="true" className={`profile-surface profile-fx-${id}`} style={{ '--profile-accent': (presentation.style as Record<string, string>)['--profile-accent'] } as CSSProperties}><span className="profile-name text-xl font-semibold">{EFFECT_SAMPLE}</span></span>
                  <span className="profile-studio-choice-label text-txt-primary">{t(`profileStudio.effects.${id}`)}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {children}
        </div>
        <div ref={previewRef} className="profile-studio-preview">
          <div className="flex items-center justify-between text-xs text-txt-secondary mb-3">
            <span>{t('profileStudio.preview')}</span><span className="glass-pill rounded-full px-2 py-1 text-txt-primary">{t('profileStudio.live')}</span>
          </div>
          <div data-profile-preview className={`${presentation.className} profile-studio-preview-card bg-surface-channel`} style={presentation.style}>
            <span aria-hidden="true" className="cosmetic-fx"><i /></span>
            <div className="neon-banner h-[112px]" style={bannerSrc
              ? { backgroundImage: `url(${bannerSrc})`, backgroundSize: 'cover', backgroundPosition: 'center' }
              : { background: presentation.banner ?? bannerFallback }} />
            <div className="relative px-5 pb-5">
              <Avatar src={avatarSrc} name={name} size={80} userId={user.homeUserId ?? user.id} user={user} profileFrame={presentation.frame}
                status={user.status} ring={{ width: 4, color: 'rgba(20,20,26,0.85)' }} className="mt-[-44px] mb-3" />
              <Username username={name} className="profile-name text-[20px] font-semibold leading-tight" />
              <div className="text-xs text-txt-tertiary mt-1 break-all">@{user.username}</div>
              {user.customStatus?.trim() && <div className="profile-custom-status text-[13px] text-txt-secondary mt-2 italic">{user.customStatus.trim()}</div>}
              {user.bio?.trim() && <div className="text-[13px] text-txt-secondary whitespace-pre-wrap break-words border-t border-white/10 mt-4 pt-4">{user.bio.trim()}</div>}
            </div>
          </div>
          <p className="text-xs text-txt-tertiary mt-3 leading-relaxed">{t('profileStudio.publicHint')}</p>
        </div>
      </div>
    </section>
  );
}
