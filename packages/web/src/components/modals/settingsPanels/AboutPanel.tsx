import { useTranslation } from 'react-i18next';
import { useHomeInstanceInfo } from '../../../hooks/useHomeInstanceInfo';
import { InstanceVersionText } from '../../ui/InstanceVersionText';
import { SourceCodeLink } from '../../ui/SourceCodeLink';

export function AboutPanel() {
  const { t } = useTranslation('common');
  const info = useHomeInstanceInfo();
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-txt-primary">{t('sourceCode.about')}</h2>
      {info && (
        <>
          <InstanceVersionText version={info.version} shwiftVersion={info.shwiftVersion} className="text-sm text-txt-secondary" />
          <SourceCodeLink sourceCodeUrl={info.sourceCodeUrl} />
        </>
      )}
    </section>
  );
}
