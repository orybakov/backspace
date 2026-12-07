import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { DesktopDownloadPanel } from '../modals/settingsPanels/DesktopDownloadPanel';

/** Public download page: anyone with the link can install this instance's desktop app. */
export function DownloadPage() {
  const { t } = useTranslation('settings');
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.instance.info()
      .then((info) => { if (!cancelled) setVersion(info.version); })
      .catch(() => { /* The panel falls back to this page when the version is unknown. */ });
    return () => { cancelled = true; };
  }, []);
  return (
    <div className="winter-auth h-full overflow-y-auto flex flex-col items-center bg-surface-base relative">
      <main className="winter-auth-card my-auto flex-shrink-0 w-full max-w-[760px] bg-surface-elevated rounded-md p-8 shadow-elevation-high relative z-10">
        <DesktopDownloadPanel version={version} standalone />
        <p className="mt-6 text-sm text-txt-secondary">
          <Link to="/channels/@me" className="text-accent-primary hover:underline">{t('desktopDownload.openWeb')}</Link>
        </p>
      </main>
    </div>
  );
}
