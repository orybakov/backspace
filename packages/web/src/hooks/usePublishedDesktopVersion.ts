import { useEffect, useState } from 'react';

/** The published feed names the version actually on disk, independently of the server version. */
export function usePublishedDesktopVersion() {
  const [version, setVersion] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    fetch('/desktop/latest.yml', { cache: 'no-cache' })
      .then(async (res) => (res.ok ? /^version:\s*(\d+\.\d+\.\d+)\s*$/m.exec(await res.text())?.[1] ?? null : null))
      .catch(() => null)
      .then((published) => { if (!cancelled) setVersion(published); });
    return () => { cancelled = true; };
  }, []);
  return version;
}
