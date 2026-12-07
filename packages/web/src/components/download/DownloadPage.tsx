import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DesktopDownloadPanel } from '../modals/settingsPanels/DesktopDownloadPanel';

/** Public download page: anyone with the link can install this instance's desktop app. */
export function DownloadPage() {
  const { t } = useTranslation('settings');
  // The published feed names the version actually on disk; undefined while loading, null when nothing is published.
  const [version, setVersion] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    fetch('/desktop/latest.yml', { cache: 'no-cache' })
      .then(async (res) => (res.ok ? /^version:\s*(\d+\.\d+\.\d+)\s*$/m.exec(await res.text())?.[1] ?? null : null))
      .catch(() => null)
      .then((published) => { if (!cancelled) setVersion(published); });
    return () => { cancelled = true; };
  }, []);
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
