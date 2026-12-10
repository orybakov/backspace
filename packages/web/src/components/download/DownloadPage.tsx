import { usePublishedDesktopVersion } from '../../hooks/usePublishedDesktopVersion';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DesktopDownloadPanel } from '../modals/settingsPanels/DesktopDownloadPanel';

/** Public download page: anyone with the link can install this instance's desktop app. */
export function DownloadPage() {
  const { t } = useTranslation('settings');
  const version = usePublishedDesktopVersion();
  return (
    <div className="winter-auth h-full overflow-y-auto flex flex-col items-center bg-surface-base relative">
      <main className="winter-auth-card my-auto flex-shrink-0 w-full max-w-[760px] bg-surface-elevated rounded-md p-8 shadow-elevation-high relative z-10">
        {version && <DesktopDownloadPanel version={version} standalone />}
        {version === null && <p className="text-sm text-txt-secondary">{t('desktopDownload.unavailable')}</p>}
        <p className="mt-6 text-sm text-txt-secondary">
          <Link to="/channels/@me" className="text-accent-primary hover:underline">{t('desktopDownload.openWeb')}</Link>
        </p>
      </main>
    </div>
  );
}
