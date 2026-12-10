import { useEffect, useRef, useState } from 'react';

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileApi }
}

/** Public site key from frontend/.env. The secret key stays in backend/.env. */
const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

/**
 * Whether a form may submit. Without a site key, local development may continue
 * (the backend skips the check without a secret key); production builds may not.
 */
export const turnstileReady = (token: string | null) => (siteKey ? Boolean(token) : import.meta.env.DEV);

let scriptPromise: Promise<TurnstileApi> | undefined;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('Verification could not load.'));
    script.onerror = () => { script.remove(); reject(new Error('Verification could not load. Check your connection and retry.')); };
    document.head.appendChild(script);
  }).catch(error => { scriptPromise = undefined; throw error; });
  return scriptPromise;
}

/**
 * Cloudflare Turnstile widget. Reports a token through onToken, or null when it expires
 * or fails. Tokens are single-use: change the `key` prop to show a fresh widget after
 * a failed submission.
 */
export function TurnstileWidget({ onToken }: { onToken: (token: string | null) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tokenRef = useRef(onToken);
  tokenRef.current = onToken;
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    let widgetId: string | undefined;
    let api: TurnstileApi | undefined;
    tokenRef.current(null);
    void loadTurnstile().then(loaded => {
      if (!active || !containerRef.current) return;
      api = loaded;
      widgetId = loaded.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'light',
        size: 'flexible',
        // The token is sent explicitly, so skip Cloudflare's hidden form field.
        'response-field': false,
        callback: (token: string) => { if (active) { setError(''); tokenRef.current(token); } },
        'expired-callback': () => { if (active) { tokenRef.current(null); setError('Verification expired. Please complete it again.'); } },
        'error-callback': () => { if (active) { tokenRef.current(null); setError('Verification could not complete. Please retry.'); } },
      });
    }).catch(cause => { if (active) setError((cause as Error).message); });
    return () => {
      active = false;
      if (widgetId) api?.remove(widgetId);
    };
  }, [attempt]);

  if (!siteKey)
    return import.meta.env.DEV
      ? <p className="m-0 text-xs text-muted">Human verification is off: add VITE_TURNSTILE_SITE_KEY to frontend/.env to enable it.</p>
      : <p role="alert" className="m-0 text-sm text-danger">Human verification is not available right now. Please try again later.</p>;

  return (
    <div className="w-full min-w-0">
      <div ref={containerRef} className="min-h-[65px] w-full" aria-label="Cloudflare Turnstile verification" />
      {error && (
        <p role="alert" className="mb-0 mt-2 text-sm text-danger">
          {error}{' '}
          <button type="button" className="font-semibold underline underline-offset-2" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry</button>
        </p>
      )}
    </div>
  );
}
