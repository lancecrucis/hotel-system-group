import { Button } from '@/components/ui/button';
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X, AlertCircle, CheckCircle2, Inbox } from 'lucide-react';
import { label } from '../../utils/format';
export function Badge({ status, text }: { status: string; text?: string }) {
  // Green = active/done, amber = waiting, red = closed — matches staff status groups.
  const tone = ['confirmed', 'completed', 'checked_in', 'checked_out', 'seated', 'paid', 'arrived', 'occupied', 'applied'].includes(status)
    ? 'border-success/35 bg-success-bg text-success'
    : ['pending', 'requested', 'processing', 'needs_preparation', 'reserved', 'refunded', 'partially_refunded'].includes(status)
      ? 'border-gold/40 bg-gold/10 text-navy'
      : ['cancelled', 'no_show', 'maintenance', 'inactive', 'declined', 'expired', 'failed'].includes(status)
        ? 'border-danger/30 bg-danger-bg text-danger'
        : status === 'admin' || status === 'hotel_staff' || status === 'restaurant_staff' || status === 'customer'
          ? 'border-border bg-white text-navy'
          : 'border-border bg-cream text-navy';
  return <span className={`inline-flex whitespace-nowrap rounded-md border px-2.5 py-[5px] text-[10px] font-semibold leading-[1.3] ${tone}`}>{text ?? label(status)}</span>;
}
export function ErrorBox({ message }: { message: string }) {
  return message ? (
    <div className="mb-5 flex items-start gap-2.5 break-words rounded-lg border border-danger/30 bg-danger-bg px-[15px] py-[13px] text-[13px] text-danger" role="alert">
      <AlertCircle size={18} />
      <span>{message}</span>
    </div>
  ) : null;
}
export function Success({ message }: { message: string }) {
  return message ? (
    <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-success/30 bg-success-bg px-[15px] py-[13px] text-[13px] text-success" role="status">
      <CheckCircle2 size={18} />
      {message}
    </div>
  ) : null;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-[50px] text-center text-muted">
      <Inbox size={30} className="mx-auto mb-2 text-gold" />
      <h3 className="mb-2 font-sans text-[22px] font-medium leading-[1.3] text-navy">{title}</h3>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <p className="font-sans text-lg text-muted" role="status">
      Loading…
    </p>
  );
}
export function PageHeader({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-[27px] flex items-center justify-between gap-5 max-[800px]:items-start max-[500px]:flex-wrap max-[500px]:gap-3">
      <div>
        <h1 className="mb-3 font-sans text-[32px] font-semibold leading-[1.15] tracking-[-0.03em] text-navy max-[800px]:text-[25px]">{title}</h1>
      </div>
      {action}
    </header>
  );
}
export function Modal({
  title,
  children,
  onClose,
  className,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog ref={ref} className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[600px] overflow-y-auto rounded-xl border border-border bg-white p-6 text-navy shadow-[0_22px_70px_rgba(30,45,74,.18)] backdrop:bg-[rgba(18,26,44,.55)] ${className ?? ''}`} onCancel={onClose} aria-labelledby={id}>
      <div className="mb-[22px] flex items-center justify-between gap-[15px]">
        <h2 className="m-0 font-sans text-xl font-semibold text-navy" id={id}>{title}</h2>
        <Button size="iconSm" variant="ghost" className="text-muted hover:bg-cream hover:text-navy" onClick={onClose} aria-label="Close dialog">
          <X size={20} />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
