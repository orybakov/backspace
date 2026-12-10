import { useTranslation } from 'react-i18next';
import { useHomeInstanceInfo } from '../../../hooks/useHomeInstanceInfo';
import { SourceCodeLink } from '../../ui/SourceCodeLink';

export function AboutPanel() {
  const { t } = useTranslation('common');
  const info = useHomeInstanceInfo();
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-txt-primary">{t('sourceCode.about')}</h2>
      {info && (
        <>
          <p className="text-sm text-txt-secondary">{t('sourceCode.version', { version: info.version })}</p>
          <SourceCodeLink sourceCodeUrl={info.sourceCodeUrl} />
        </>
      )}
    </section>
  );
}
