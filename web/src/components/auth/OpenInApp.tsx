'use client';

import { useEffect } from 'react';

/**
 * Shown on auth pages reached from emails sent to the mobile app (app=1).
 * Auto-attempts the app deep link on mobile devices and renders an
 * "Open in the app" button as a manual fallback. When the app is not
 * installed the normal web flow remains fully usable.
 */
export function OpenInApp({ deepLink }: { deepLink: string }) {
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
    const t = setTimeout(() => {
      window.location.href = deepLink;
    }, 400);
    return () => clearTimeout(t);
  }, [deepLink]);

  return (
    <a
      href={deepLink}
      className="mt-4 block rounded-lg border border-primary-200 bg-primary-50 px-4 py-3 text-center text-sm font-medium text-primary-700 hover:bg-primary-100"
    >
      Open in the Digit Properties app
    </a>
  );
}
