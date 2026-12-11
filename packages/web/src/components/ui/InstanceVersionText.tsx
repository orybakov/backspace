import { useTranslation } from 'react-i18next';

interface InstanceVersionTextProps {
  version: string;
  shwiftVersion?: string | null;
  className?: string;
}

export function InstanceVersionText({ version, shwiftVersion, className }: InstanceVersionTextProps) {
  const { t } = useTranslation(['common']);
  const text = shwiftVersion?.trim()
    ? t('common:sourceCode.versionWithCore', { shwiftVersion, version })
    : t('common:sourceCode.version', { version });
  return <p className={className}>{text}</p>;
}
