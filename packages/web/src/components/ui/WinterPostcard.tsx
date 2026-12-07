import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWinterEvent } from '../../hooks/useWinterEvent';

/** Calendar days until 1 January, independent of DST; zero during the first half of January. */
export function daysUntilNewYear(now = new Date()) {
  if (now.getMonth() === 0 && now.getDate() <= 14) return 0;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.UTC(now.getFullYear() + 1, 0, 1) - today) / 86_400_000);
}

/** The year being welcomed: next year until mid-January, when it is the current one. */
export function celebratedYear(now = new Date()) {
  return now.getMonth() === 0 && now.getDate() <= 14 ? now.getFullYear() : now.getFullYear() + 1;
}

export function WinterPostcard() {
  const enabled = useWinterEvent();
  const { t } = useTranslation('common');
  const [days, setDays] = useState(daysUntilNewYear);
  useEffect(() => {
    if (!enabled) return;
    setDays(daysUntilNewYear());
    const timer = window.setInterval(() => setDays(daysUntilNewYear()), 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  if (!enabled) return null;
  return <div className="winter-postcard">
    <small>{t('winter.season', { year: celebratedYear() })}</small>
    <strong>{t('winter.title')}</strong>
    <span className="winter-countdown">{days ? t('winter.countdown', { count: days }) : t('winter.celebrate')}</span>
  </div>;
}
