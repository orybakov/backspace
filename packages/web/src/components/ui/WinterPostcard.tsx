import { useTranslation } from 'react-i18next';

export function WinterPostcard() {
  const { t } = useTranslation('common');
  if (document.documentElement.dataset.event !== 'winter-lights') return null;
  return <div className="winter-postcard">
    <small>{t('winter.season')}</small>
    <strong>{t('winter.title')}</strong>
  </div>;
}
