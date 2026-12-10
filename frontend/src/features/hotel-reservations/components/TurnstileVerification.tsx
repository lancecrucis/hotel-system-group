import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/common';
import { TurnstileWidget, turnstileReady } from '@/components/ui/turnstile';
import { api, send } from '@/services/client';

/** Checks a Turnstile token with the backend, then calls onVerified. */
export function TurnstileVerification({ onVerified }: { onVerified: () => void }) {
  const [widgetKey, setWidgetKey] = useState(0);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  async function check(token: string | null) {
    if (!token) return;
    setChecking(true);
    setError('');
    try {
      await api('/auth/turnstile/verify', send('POST', { token }));
      onVerified();
    } catch (cause) {
      setError((cause as Error).message);
      setWidgetKey(value => value + 1); // Tokens are single-use: show a fresh check.
    } finally {
      setChecking(false);
    }
  }

  return <div>
    <TurnstileWidget key={widgetKey} onToken={token => void check(token)} />
    {checking && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden="true" />Checking verification…</p>}
    {error && <p role="alert" className="mb-0 mt-3 text-sm text-danger">{error}</p>}
  </div>;
}

/** Human check shown before continuing to payment. */
export function TurnstileVerificationModal({ onVerified, onCancel }: { onVerified: () => void; onCancel: () => void }) {
  return <Modal title="Quick verification" onClose={onCancel} className="max-w-[520px]">
    <p className="mb-4 text-sm leading-6 text-muted">Complete the check below to continue to payment.</p>
    <TurnstileVerification onVerified={onVerified} />
    <div className="mt-5 flex flex-wrap gap-2">
      {/* Local development without a site key: the backend skips the check, so allow continuing. */}
      {turnstileReady(null) && <Button type="button" onClick={onVerified}>Continue</Button>}
      <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
    </div>
  </Modal>;
}
