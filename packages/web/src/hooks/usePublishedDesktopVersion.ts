import { useEffect, useState } from 'react';

/** The published feed names the version actually on disk, independently of the server version. */
export function usePublishedDesktopVersion() {
  const [version, setVersion] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      if (!cancelled) setVersion(null);
    }, 5000);
    fetch('/desktop/latest.yml', { cache: 'no-cache', signal: controller.signal })
      .then(async (res) => (res.ok ? /^version:\s*(\d+\.\d+\.\d+)\s*$/m.exec(await res.text())?.[1] ?? null : null))
      .catch(() => null)
      .then((published) => {
        clearTimeout(timeout);
        if (!cancelled && !controller.signal.aborted) setVersion(published);
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);
  return version;
}
