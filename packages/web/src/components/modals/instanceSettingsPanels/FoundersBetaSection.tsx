import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FoundersBetaSummary } from '@backspace/shared';
import { api } from '../../../api/client';
import { useFormatters } from '../../../i18n/formatters';

function Metrics({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-txt-primary">{title}</h4>
      <dl className="grid grid-cols-1 desktop:grid-cols-2 gap-x-4 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 rounded-md bg-white/[0.03] px-2.5 py-2">
            <dt className="text-xs text-txt-secondary">{label}</dt>
            <dd className="text-sm font-medium tabular-nums text-txt-primary">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function FoundersBetaSection() {
  const { t } = useTranslation('telemetry');
  const f = useFormatters();
  const headingId = useId();
  const [summary, setSummary] = useState<FoundersBetaSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      if (typeof api.admin.foundersAnalytics !== 'function') {
        setError(true);
        return;
      }
      setSummary(await api.admin.foundersAnalytics());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const retention = (rate: number | null, retained: number, eligible: number) => rate === null
    ? '—'
    : `${f.formatPercent(rate * 100)} (${f.formatNumber(retained)}/${f.formatNumber(eligible)})`;
  const progress = summary ? Math.min(100, Math.round((summary.founders.claimed / summary.founders.limit) * 100)) : 0;

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="text-base font-semibold text-txt-primary">{t('founders.title')}</h3>
          <p className="text-xs text-txt-secondary mt-1">{t('founders.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="px-3 py-1.5 text-sm text-txt-secondary hover:text-txt-primary bg-white/[0.04] hover:bg-white/[0.08] rounded-lg transition-colors disabled:opacity-50"
        >
          {t('founders.refresh')}
        </button>
      </div>
      <p className="rounded-md bg-accent-primary/10 px-3 py-2 text-xs text-txt-secondary">{t('founders.localOnly')}</p>
      {loading && <p role="status" className="text-xs text-txt-secondary">{t('founders.loading')}</p>}
      {error && <p role="alert" className="text-xs text-txt-danger">{t('founders.error')}</p>}
      {summary && (
        <>
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-txt-primary">{t('founders.slotsTitle')}</h4>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-lg font-semibold tabular-nums text-txt-primary">{t('founders.slotsProgress', { claimed: f.formatNumber(summary.founders.claimed), limit: f.formatNumber(summary.founders.limit) })}</span>
              <span className="text-xs text-txt-secondary">{t('founders.slotsRemaining', { remaining: f.formatNumber(summary.founders.remaining) })}</span>
            </div>
            <div role="progressbar" aria-label={t('founders.slotsTitle')} aria-valuenow={progress} className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-accent-primary" style={{ width: `${progress}%` }} />
            </div>
          </div>
          <Metrics title={t('founders.engagementTitle')} rows={[
            [t('founders.dau'), f.formatNumber(summary.engagement.dauMeaningful)],
            [t('founders.wau'), f.formatNumber(summary.engagement.wauMeaningful)],
            [t('founders.activeSpaces'), f.formatNumber(summary.engagement.activeSpaces7d)],
            [t('founders.d1'), retention(summary.retention.d1Rate, summary.retention.d1Retained, summary.retention.d1Eligible)],
            [t('founders.d7'), retention(summary.retention.d7Rate, summary.retention.d7Retained, summary.retention.d7Eligible)],
          ]} />
          <Metrics title={t('founders.funnelTitle')} rows={[
            [t('founders.signedUp'), f.formatNumber(summary.funnel.signedUp)],
            [t('founders.inviteRedeemed'), f.formatNumber(summary.funnel.inviteRedeemed)],
            [t('founders.joinedSpace'), f.formatNumber(summary.funnel.joinedSpace)],
            [t('founders.sentMessage'), f.formatNumber(summary.funnel.sentMessage)],
            [t('founders.joinedVoice'), f.formatNumber(summary.funnel.joinedVoice)],
            [t('founders.claimedCosmetic'), f.formatNumber(summary.funnel.claimedCosmetic)],
            [t('founders.activated24h'), f.formatNumber(summary.funnel.activated24h)],
          ]} />
        </>
      )}
    </section>
  );
}
