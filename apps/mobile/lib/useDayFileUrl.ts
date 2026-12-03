import { useEffect, useState } from 'react';

/** Signed URL for a day menu's original file. `reloadKey` changes on each screen reload, since URLs expire. */
export function useDayFileUrl(apiBase: string | undefined, token: string | undefined, planId: string | null, day: string | null, reloadKey: unknown) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    setUrl(null);
    if (!token || !planId || !day) return;
    fetch(`${apiBase}/api/plans/download-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ plan_id: planId, day }),
    })
      .then(async (res) => (res.ok ? ((await res.json()) as { signed_url?: string }).signed_url : null))
      .then((u) => !stale && setUrl(u ?? null))
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [apiBase, token, planId, day, reloadKey]);
  return url;
}
