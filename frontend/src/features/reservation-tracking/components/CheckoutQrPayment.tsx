import { useCallback, useEffect, useRef, useState } from 'react';
import { toDataURL } from 'qrcode';
import { Button } from '@/components/ui/button';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { api, send } from '../../../services/client';
import { money } from '../../../utils/format';

/** Server view of the stay's latest checkout QR (see backend checkout-qr.ts). */
type CheckoutQr = {
  id: string;
  status: 'creating' | 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'needs_review';
  amount: number;
  currency: string;
  qr_string: string;
  expires_at: string;
  expired: boolean;
  failure_code: string;
  error: string;
  payment_reference: string | null;
  paid_at: string | null;
  balance_changed: boolean;
};
type QrState = { balance_due: number; configured: boolean; test_mode: boolean; server_time: string; qr: CheckoutQr | null };

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/**
 * QR Ph collection inside the checkout modal. Everything shown comes from the server: the QR is
 * paid only when the backend has verified it with Xendit (webhook → Socket.IO, or polling).
 * Closing the modal loses nothing; reopening shows the same QR or the recorded payment.
 */
export function CheckoutQrPayment({ reservationId, onPaid }: {
  reservationId: string;
  onPaid: (amount: number, reference: string | null) => void;
}) {
  const [state, setState] = useState<QrState | null>(null);
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const offset = useRef(0); // server clock − browser clock
  const lastStatus = useRef<string | null>(null);
  const path = `/payments/checkout-qr/${reservationId}`;

  const apply = useCallback((next: QrState) => {
    offset.current = Date.parse(next.server_time) - Date.now();
    setState(next);
    const previous = lastStatus.current;
    lastStatus.current = next.qr?.status ?? null;
    // Report only a payment confirmed while this modal was watching an open QR.
    if (next.qr?.status === 'paid' && previous && previous !== 'paid') onPaid(next.qr.amount, next.qr.payment_reference);
  }, [onPaid]);

  const load = useCallback(async () => {
    try {
      apply(await api<QrState>(path));
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, [apply, path]);

  async function act(suffix: '' | '/cancel' | '/simulate') {
    setBusy(true);
    setError('');
    try {
      apply(await api<QrState>(`${path}${suffix}`, send('POST')));
    } catch (cause) {
      setError((cause as Error).message);
      void load();
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, [load]);

  // Live updates: the backend pings staff sockets when this stay's QR changes.
  useEffect(() => {
    const onUpdate = (event: Event) => {
      if ((event as CustomEvent<{ reservation_id?: string }>).detail?.reservation_id === reservationId) void load();
    };
    window.addEventListener('checkout-qr-updated', onUpdate);
    return () => window.removeEventListener('checkout-qr-updated', onUpdate);
  }, [load, reservationId]);

  const qr = state?.qr ?? null;
  const open = qr?.status === 'pending' || qr?.status === 'creating';

  // Fallback while a QR is open (missed socket event, webhook not reachable in local dev).
  useEffect(() => {
    if (!open) return;
    const poll = window.setInterval(() => void load(), 10_000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearInterval(poll); window.clearInterval(tick); };
  }, [open, load]);

  const remaining = qr ? Date.parse(qr.expires_at) - (now + offset.current) : 0;
  const live = qr?.status === 'pending' && !qr.expired && remaining > 0 && Boolean(qr.qr_string);

  // At expiry, ask the server: it re-checks the payment with Xendit and closes the old QR.
  useEffect(() => {
    if (qr?.status !== 'pending' || remaining > 0) return;
    const timer = window.setTimeout(() => void load(), 1500);
    return () => window.clearTimeout(timer);
  }, [qr?.status, remaining <= 0, load]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!live || !qr) { setImage(''); return; }
    let cancelled = false;
    toDataURL(qr.qr_string, { width: 240, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setImage(url); })
      .catch(() => { if (!cancelled) setError('The QR code could not be drawn. Generate a new one.'); });
    return () => { cancelled = true; };
  }, [live, qr?.qr_string]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return error ? <ErrorBox message={error} /> : <Loading />;
  if (!state.configured)
    return <p className="m-0 rounded-lg border border-border-soft bg-surface px-3.5 py-3 text-sm text-muted">QR Ph is not set up on the server. Use another payment method.</p>;

  const due = state.balance_due;
  const statusBox = 'flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm';

  return (
    <div className="grid gap-3">
      <ErrorBox message={error} />

      {qr?.status === 'paid' && due <= 0 && (
        <div className={`${statusBox} border-success/30 bg-success-bg text-success`} role="status">
          <span>Payment received{qr.payment_reference ? ` · ${qr.payment_reference}` : ''}</span>
          <strong className="tabular-nums">{money(qr.amount)}</strong>
        </div>
      )}

      {qr?.status === 'needs_review' && (
        <p className="m-0 rounded-lg border border-danger/30 bg-danger-bg px-3.5 py-3 text-sm text-danger" role="alert">
          Xendit reported a payment that did not match this QR. Check it in the Xendit dashboard before collecting again.
        </p>
      )}

      {open && !live && (
        <div className={`${statusBox} border-gold/40 bg-gold/10 text-navy`} role="status">
          <span>{qr?.status === 'creating' ? 'Generating QR code…' : 'QR expired · checking the payment with Xendit…'}</span>
        </div>
      )}

      {live && qr && (
        <div className="grid justify-items-center gap-3 rounded-lg border border-border-soft p-4 text-center">
          {image ? <img src={image} alt={`QR Ph code for ${money(qr.amount)}`} width={240} height={240} className="rounded-md" /> : <div className="h-[240px] w-[240px]" />}
          <div>
            <p className="m-0 text-xs text-muted">Scan with any QR Ph banking or e-wallet app</p>
            <strong className="mt-1 block text-2xl tabular-nums text-navy">{money(qr.amount)}</strong>
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold text-navy" role="status" aria-live="polite">
              <span className="h-2 w-2 animate-pulse rounded-full bg-gold" aria-hidden="true" />
              Waiting for payment
            </span>
            <span className={`font-semibold tabular-nums ${remaining <= 60_000 ? 'text-danger' : 'text-navy'}`} role="timer">
              Expires in {clock(remaining)}
            </span>
          </div>
          {qr.failure_code && (
            <p className="m-0 w-full text-left text-xs text-danger">Last attempt failed ({qr.failure_code.replaceAll('_', ' ').toLowerCase()}). The guest can scan again.</p>
          )}
          {qr.balance_changed && (
            <p className="m-0 w-full text-left text-xs text-danger">The balance changed to {money(due)}. Generate an updated QR code.</p>
          )}
          <div className="flex w-full flex-wrap justify-end gap-2">
            {qr.balance_changed && <Button type="button" size="sm" disabled={busy} onClick={() => void act('')}>Update QR code</Button>}
            {state.test_mode && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void act('/simulate')}>Simulate payment (test)</Button>}
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void act('/cancel')}>Cancel QR</Button>
          </div>
        </div>
      )}

      {!open && qr?.status !== 'needs_review' && due > 0 && (
        <>
          {qr?.status === 'expired' && <p className="m-0 text-xs text-muted">The previous QR code expired unpaid.</p>}
          {qr?.status === 'cancelled' && <p className="m-0 text-xs text-muted">The previous QR code was cancelled.</p>}
          {qr?.status === 'failed' && <p className="m-0 text-xs text-danger">The previous QR code could not be used{qr.failure_code ? ` (${qr.failure_code.replaceAll('_', ' ').toLowerCase()})` : ''}.{qr.error ? ` ${qr.error}` : ''}</p>}
          <Button type="button" variant="outline" disabled={busy} onClick={() => void act('')}>
            {busy ? 'Generating…' : `${qr && qr.status !== 'paid' ? 'Generate new' : 'Generate'} QR Ph code · ${money(due)}`}
          </Button>
        </>
      )}
    </div>
  );
}
