import { useTranslation } from 'react-i18next';
import { THEMES, useAppearanceStore } from '../../../stores/appearanceStore';
import { THEME_ACCENTS } from '../../../platform/appearance';
import { useWinterEvent, seasonalEventAvailable } from '../../../hooks/useWinterEvent';

const STUDIO_NAME = 'Interface Studio';
const PREVIEW_NAMES = ['Alex', 'Sam'] as const;
const SWATCHES = ['#7c6cf6', '#ad4de0', '#167f94', '#c14879', '#288450', '#a35d16'];
const THEME_NAMES = { aether: 'Aether Drift', cyberpunk: 'Cyberpunk Neon', oled: 'OLED Black' } as const;
const THEME_SWATCHES = {
  aether: ['#0b0b10', '#1a1a23', '#7c6cf6'],
  cyberpunk: ['#080812', '#100f1f', '#ad4de0'],
  oled: ['#000000', '#141414', '#7c6cf6'],
};

export function InterfaceStudio() {
  const { t } = useTranslation(['settings', 'common']);
  const winter = useWinterEvent();
  const seasonAvailable = seasonalEventAvailable();
  const theme = useAppearanceStore(state => state.theme);
  const accent = useAppearanceStore(state => state.accent);
  const density = useAppearanceStore(state => state.density);
  const animations = useAppearanceStore(state => state.animations);
  const seasonal = useAppearanceStore(state => state.seasonal);
  const storageAvailable = useAppearanceStore(state => state.storageAvailable);
  const update = useAppearanceStore(state => state.update);
  const reset = useAppearanceStore(state => state.reset);
  const effectiveAccent = accent ?? THEME_ACCENTS[theme];

  return (
    <section className="interface-studio" aria-labelledby="studio-title">
      <div className="mb-5">
        <p className="text-xs font-semibold tracking-widest uppercase text-accent-lavender mb-2">{STUDIO_NAME}</p>
        <h3 id="studio-title" className="text-xl font-semibold text-txt-primary">{t('studio.title')}</h3>
        <p className="text-sm text-txt-secondary mt-2">{t('studio.description')}</p>
      </div>
      {winter && (
        <p className="mb-4 text-sm text-txt-secondary">{t('common:winter.preferences')}</p>
      )}
      {!storageAvailable && <p role="alert" className="text-sm text-txt-warning mb-4">{t('studio.storageWarning')}</p>}
      <div className="studio-layout">
        <div className="space-y-6 min-w-0">
          <fieldset>
            <legend className="text-sm font-semibold text-txt-primary mb-3">{t('studio.theme')}</legend>
            <div className="grid gap-2">
              {THEMES.map(value => (
                <label key={value} className={`flex items-center gap-3 rounded-xl p-3 cursor-pointer border border-border-soft ${theme === value ? 'bg-accent-primary/15 ring-1 ring-accent-primary' : 'bg-surface-channel hover:bg-surface-elevated'}`}>
                  <input type="radio" name="studio-theme" value={value} checked={theme === value}
                    onChange={() => update({ theme: value })} className="accent-accent-primary h-4 w-4 shrink-0" />
                  <span className="flex-1 text-sm text-txt-primary">{THEME_NAMES[value]}</span>
                  <span aria-hidden="true" className="flex overflow-hidden rounded-md">
                    {THEME_SWATCHES[value].map((color, index) => <span key={index} className="w-5 h-7" style={{ backgroundColor: color }} />)}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold text-txt-primary mb-3">{t('studio.accent')}</legend>
            <div className="flex flex-wrap gap-2 mb-3">
              {SWATCHES.map(color => (
                <button type="button" key={color} aria-label={`${t('studio.accent')} ${color}`}
                  aria-pressed={effectiveAccent === color} onClick={() => update({ accent: color })}
                  className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center"
                  style={{ backgroundColor: color }}>
                  {effectiveAccent === color && <span aria-hidden="true" className="text-white font-bold">✓</span>}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="studio-accent" className="text-sm text-txt-secondary">{t('studio.customColor')}</label>
              <input type="color" id="studio-accent" value={effectiveAccent} onChange={event => update({ accent: event.target.value })}
                className="w-10 h-9 cursor-pointer bg-transparent rounded-md" />
              <button type="button" onClick={() => update({ accent: null })} className="text-sm text-accent-lavender hover:underline">{t('studio.themeAccent')}</button>
            </div>
            <p className="text-xs text-txt-secondary mt-2">{t('studio.contrastHint')}</p>
          </fieldset>
          <div>
            <label htmlFor="studio-density" className="block text-sm font-semibold text-txt-primary mb-2">{t('studio.density')}</label>
            <select id="studio-density" className="input-standard w-full" value={density}
              onChange={event => update({ density: event.target.value === 'compact' ? 'compact' : 'comfortable' })}>
              <option value="comfortable">{t('studio.comfortable')}</option>
              <option value="compact">{t('studio.compact')}</option>
            </select>
          </div>
          <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-channel cursor-pointer">
            <input type="checkbox" aria-labelledby="studio-motion-label" aria-describedby="studio-motion-hint" checked={animations} onChange={event => update({ animations: event.target.checked })}
              className="h-4 w-4 mt-1 shrink-0 accent-accent-primary" />
            <span><span id="studio-motion-label" className="block text-sm font-semibold text-txt-primary">{t('studio.animations')}</span>
              <span id="studio-motion-hint" className="block text-xs text-txt-secondary mt-1">{t('studio.motionHint')}</span></span>
          </label>
          {seasonAvailable && (
            <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-channel cursor-pointer">
              <input type="checkbox" aria-labelledby="studio-season-label" aria-describedby="studio-season-hint" checked={seasonal} onChange={event => update({ seasonal: event.target.checked })}
                className="h-4 w-4 mt-1 shrink-0 accent-accent-primary" />
              <span><span id="studio-season-label" className="block text-sm font-semibold text-txt-primary">{t('studio.seasonal')}</span>
                <span id="studio-season-hint" className="block text-xs text-txt-secondary mt-1">{t('studio.seasonalHint')}</span></span>
            </label>
          )}
          <button type="button" onClick={reset} className="w-full px-4 py-2.5 rounded-lg bg-surface-elevated text-sm text-txt-primary hover:bg-interactive-active">{t('studio.reset')}</button>
        </div>
        <aside className="studio-preview min-w-0" aria-label={t('studio.preview')}>
          <div className="flex items-center justify-between mb-3 gap-2">
            <h4 className="text-sm font-semibold text-txt-primary">{t('studio.preview')}</h4>
            <span className="text-xs text-txt-positive">{winter ? t('common:winter.title') : t('studio.live')}</span>
          </div>
          <div className="studio-preview-card rounded-2xl overflow-hidden border border-border-soft bg-surface-chat shadow-glass">
            <div className="bg-surface-channel px-4 py-3 text-sm text-txt-primary border-b border-border-soft"># {t('studio.previewChannel')}</div>
            <div className="py-3">
              <div className="message-row" data-message-group="first">
                <div className="w-10 h-10 rounded-full bg-accent-primary text-white flex items-center justify-center shrink-0 font-semibold">{PREVIEW_NAMES[0][0]}</div>
                <div className="min-w-0"><p className="text-sm font-semibold text-txt-primary">{PREVIEW_NAMES[0]} <span className="text-xs font-normal text-txt-secondary">12:40</span></p>
                  <p className="text-sm text-txt-message mt-1">{t('studio.previewMessage')}</p></div>
              </div>
              <div className="message-row" data-message-group="continuation">
                <div className="w-10 shrink-0" aria-hidden="true" />
                <p className="text-sm text-txt-secondary">{t('studio.previewReply')}</p>
              </div>
              <div className="message-row" data-message-group="first">
                <div className="w-10 h-10 rounded-full bg-accent-sky/15 text-accent-sky flex items-center justify-center shrink-0 font-semibold">{PREVIEW_NAMES[1][0]}</div>
                <div><p className="text-sm font-semibold text-txt-primary">{PREVIEW_NAMES[1]}</p><p className="text-sm text-txt-message mt-1">{t('studio.previewSecond')}</p></div>
              </div>
            </div>
            <div className="m-3 p-3 rounded-lg bg-surface-input text-xs text-txt-secondary">{t('studio.previewComposer')}</div>
            <div className="glass-strip px-3 py-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs text-txt-positive"><span className="h-2 w-2 rounded-full bg-status-online" />{t('studio.previewVoice')}</span>
              <button type="button" disabled className="bg-accent-primary rounded-md px-3 py-1.5 text-xs text-white">{t('studio.previewAction')}</button>
            </div>
          </div>
          <p className="text-xs text-txt-secondary mt-3">{t('studio.localOnly')}</p>
        </aside>
      </div>
    </section>
  );
}
