import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, send } from '@/services/client';

type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: Turnstile }
}

let scriptPromise: Promise<Turnstile> | undefined;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) scriptPromise = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('Verification could not load.'));
    script.onerror = () => { script.remove(); reject(new Error('Verification could not load. Check your connection and retry.')); };
    document.head.appendChild(script);
  }).catch(error => { scriptPromise = undefined; throw error; });
  return scriptPromise;
}

export function TurnstileVerification({ onVerified }: { onVerified: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const verifiedRef = useRef(onVerified);
  verifiedRef.current = onVerified;
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    let widgetId: string | undefined;
    let turnstile: Turnstile | undefined;
    void loadTurnstile().then(apiWidget => {
      if (!active || !containerRef.current) return;
      turnstile = apiWidget;
      widgetId = apiWidget.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'light',
        callback: async (token: string) => {
          if (!active) return;
          setChecking(true);
          setError('');
          try {
            await api('/auth/turnstile/verify', send('POST', { token }));
            if (active) verifiedRef.current();
          } catch (cause) {
            if (active) {
              setError((cause as Error).message);
              if (widgetId) apiWidget.reset(widgetId);
            }
          } finally {
            if (active) setChecking(false);
          }
        },
        'error-callback': () => { if (active) setError('Verification could not load. Please retry or use your camera.'); },
        'expired-callback': () => { if (active) setError('Verification expired. Please complete it again.'); },
      });
    }).catch(cause => { if (active) setError((cause as Error).message); });
    return () => {
      active = false;
      if (widgetId) turnstile?.remove(widgetId);
    };
  }, [siteKey, attempt]);

  if (!siteKey) return <p role="alert" className="text-sm text-danger">This method needs a Turnstile site key. Please use face verification.</p>;
  return <div>
    <div ref={containerRef} className="min-h-[65px]" aria-label="Cloudflare Turnstile verification" />
    {checking && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden="true" />Checking verification…</p>}
    {error && <div role="alert" className="mt-3 text-sm text-danger">{error} <button type="button" className="font-semibold underline underline-offset-2" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry</button></div>}
  </div>;
}
