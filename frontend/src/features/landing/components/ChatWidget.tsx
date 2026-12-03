import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Sparkles, Check, LoaderCircle, Trash2 } from 'lucide-react';
import { api, send } from '../../../services/client';
import { dateLabel, label, money } from '../../../utils/format';

type RoomCard = { type: 'rooms'; rooms: Array<{ id: string; room_number: string; room_type: string; price_per_night: string; capacity: number; bed_count: number; bed_type: string; breakfast_included: boolean }> };
type Reservation = { reference: string; status: string; room_type?: string; room_number?: string; check_in?: string; check_out?: string; guest_count?: number; total?: string };
type ConfirmationCard =
  | { type: 'booking_confirmation'; intent_id: string; expires_at: string; reservation: Reservation; state?: 'pending' | 'done' | 'cancelled' | 'error' }
  | { type: 'cancellation_confirmation'; intent_id: string; expires_at: string; reservation: Reservation; reason: string; state?: 'pending' | 'done' | 'cancelled' | 'error' };
type Card =
  | RoomCard
  | ConfirmationCard
  | { type: 'reservation_status'; reservation: Reservation }
  | { type: 'reservation_list'; reservations: Reservation[] };
type Message = { from: 'bot' | 'user'; text: string; cards?: Card[]; activity?: string[] };
type ChatResponse = { reply: string; cards?: Card[]; activity?: string[] };

const agentGreeting = 'Welcome to LA Illustrada. I can help you search live room availability, prepare a room booking, cancel your room reservation, or check its status.';
const guestGreeting = 'Welcome to LA Illustrada. Ask me about check-in times, dining, payments, and general hotel information.';
const agentQuickReplies = ['What can you help with?', 'Find a room', 'Check my reservation'];
const guestQuickReplies = ['What are the check-in times?', 'How do I book a room?', 'Do you accept card payments?'];
const processingSteps = ['Understanding your request', 'Checking live hotel information', 'Preparing a secure response'];

function inlineAssistantText(value: string) {
  const normalized = value.replace(/\$(?=\s?\d)/g, '₱');
  return normalized.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : <span key={index}>{part}</span>,
  );
}

function AssistantText({ text }: { text: string }) {
  return (
    <div className="grid gap-1">
      {text.split(/\r?\n/).map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <span className="h-1" key={index} />;
        if (trimmed.startsWith('- '))
          return <div className="flex gap-2" key={index}><span aria-hidden="true">•</span><span>{inlineAssistantText(trimmed.slice(2))}</span></div>;
        return <div className="flex gap-2" key={index}><span>{inlineAssistantText(trimmed)}</span></div>;
      })}
    </div>
  );
}

function ReservationDetails({ reservation }: { reservation: Reservation }) {
  return (
    <div className="mt-2 grid gap-1 border-t border-[#d4c4b0] pt-2 text-xs">
      {reservation.room_type && <strong>{reservation.room_type}{reservation.room_number ? ` · Room ${reservation.room_number}` : ''}</strong>}
      {reservation.check_in && reservation.check_out && <span>{dateLabel(reservation.check_in)} – {dateLabel(reservation.check_out)}</span>}
      {reservation.guest_count && <span>{reservation.guest_count} guest{reservation.guest_count === 1 ? '' : 's'}</span>}
      {reservation.total && <strong>Total {money(reservation.total)}</strong>}
      {reservation.reference !== 'Pending confirmation' && <span>Reference: {reservation.reference}</span>}
    </div>
  );
}

function isConfirmationCard(card: Card): card is ConfirmationCard {
  return card.type === 'booking_confirmation' || card.type === 'cancellation_confirmation';
}

function CardView({ card, onReview, onCancel, busy }: { card: Card; onReview: (card: ConfirmationCard) => void; onCancel: (intentId: string) => void; busy: string | null }) {
  if (card.type === 'rooms') return <div className="mt-2 grid gap-2">{card.rooms.length === 0 && <span className="text-xs">No rooms are available for those dates.</span>}{card.rooms.slice(0, 5).map((room) => <div className="border border-[#d4c4b0] bg-[#ffffff] p-2.5" key={room.id}><div className="flex items-start justify-between gap-2"><strong>{room.room_type}</strong><span className="font-sans text-[15px]">{money(room.price_per_night)}</span></div><div className="mt-1 text-xs text-[#5a6578]">Room {room.room_number} · up to {room.capacity} · {room.bed_count} {room.bed_type} bed{room.bed_count === 1 ? '' : 's'}</div>{room.breakfast_included && <div className="mt-1 text-[10px] uppercase tracking-[.12em] text-[#b08d57]">Breakfast included</div>}</div>)}</div>;
  if (isConfirmationCard(card)) {
    const isBooking = card.type === 'booking_confirmation';
    const state = card.state ?? 'pending';
    return <div className="mt-2 border border-[#d4c4b0] bg-[#ffffff] p-3"><div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-[.12em] text-[#b08d57]"><span>{isBooking ? 'Review room booking' : 'Review cancellation'}</span>{state === 'done' && <Check size={14} aria-label="Completed" />}</div><ReservationDetails reservation={card.reservation} />{!isBooking && <p className="mt-2 text-xs text-[#5a6578]">Reason: {card.reason}</p>}{state === 'pending' && <div className="mt-3 flex gap-2"><button className="flex-1 bg-[#b08d57] px-2 py-2 text-xs font-semibold text-white disabled:opacity-50" disabled={busy === card.intent_id} onClick={() => onReview(card)}>{busy === card.intent_id ? <LoaderCircle className="mx-auto animate-spin" size={14} /> : 'Review & confirm'}</button><button className="border border-[#b08d57] px-3 py-2 text-xs text-[#b08d57]" disabled={busy === card.intent_id} onClick={() => onCancel(card.intent_id)}>Dismiss</button></div>}{state === 'done' && <p className="mt-2 text-xs text-[#2f6b4f]">Completed successfully.</p>}{state === 'cancelled' && <p className="mt-2 text-xs text-[#5a6578]">Dismissed. No changes were made.</p>}{state === 'error' && <p className="mt-2 text-xs text-[#b54724]">This confirmation could not be completed. Please start again.</p>}</div>;
  }
  if (card.type === 'reservation_status') return <div className="mt-2 border border-[#d4c4b0] bg-[#ffffff] p-3"><strong>{label(card.reservation.status)}</strong><ReservationDetails reservation={card.reservation} /></div>;
  return <div className="mt-2 grid gap-2">{card.reservations.length === 0 && <span className="text-xs">There are no hotel reservations in your account.</span>}{card.reservations.map((reservation) => <div className="border border-[#d4c4b0] bg-[#ffffff] p-2.5" key={reservation.reference}><strong>{reservation.reference}</strong><span className="ml-2 text-xs">{label(reservation.status)}</span><ReservationDetails reservation={reservation} /></div>)}</div>;
}

function ConfirmationModal({ card, busy, error, onConfirm, onDismiss, onClose }: {
  card: ConfirmationCard;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onDismiss: () => void;
  onClose: () => void;
}) {
  const isBooking = card.type === 'booking_confirmation';
  const expires = card.expires_at ? new Date(card.expires_at) : null;
  const expiresLabel = expires && !Number.isNaN(expires.getTime())
    ? expires.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="assistant-confirm-title">
      <div className="absolute inset-0 bg-[#1e2d4a]/55 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[360px] border border-[#d8d2ca] bg-[#ffffff] p-5 shadow-[0_26px_60px_rgba(30,45,74,.35)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#b08d57]">{isBooking ? 'Confirm booking' : 'Confirm cancellation'}</p>
            <h2 id="assistant-confirm-title" className="mt-1 text-base font-semibold text-[#1e2d4a]">
              {isBooking ? 'Review before you book' : 'Review before you cancel'}
            </h2>
          </div>
          <button type="button" className="p-1 text-[#5a6578] hover:text-[#1e2d4a]" onClick={onClose} aria-label="Close confirmation">
            <X size={16} />
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#5a6578]">
          {isBooking
            ? 'Nothing is reserved until you confirm. Final availability is rechecked when you confirm.'
            : 'The reservation is only cancelled after you confirm. This cannot be undone from the chat.'}
        </p>
        <div className="mt-3 border border-[#d4c4b0] bg-[#f4f1ec] p-3 text-xs text-[#1e2d4a]">
          <ReservationDetails reservation={card.reservation} />
          {!isBooking && <p className="mt-2 text-[#5a6578]">Reason: {card.reason}</p>}
          {expiresLabel && <p className="mt-2 text-[10px] uppercase tracking-[.08em] text-[#5a6578]">Expires {expiresLabel}</p>}
        </div>
        {error && <p className="mt-3 text-xs text-[#b54724]" role="alert">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="flex-1 bg-[#b08d57] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? <LoaderCircle className="mx-auto animate-spin" size={14} /> : isBooking ? 'Confirm booking' : 'Confirm cancellation'}
          </button>
          <button
            type="button"
            className="border border-[#b08d57] px-3 py-2.5 text-xs text-[#b08d57] disabled:opacity-50"
            disabled={busy}
            onClick={onDismiss}
          >
            Go back
          </button>
        </div>
        <p className="mt-2 text-center text-[10px] text-[#5a6578]">You can close this and review the card in chat instead.</p>
      </div>
    </div>
  );
}

export type ChatWidgetMode = 'agent' | 'guest';

export function ChatWidget({ mode = 'agent' }: { mode?: ChatWidgetMode }) {
  const isGuest = mode === 'guest';
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([{ from: 'bot', text: isGuest ? guestGreeting : agentGreeting }]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [modalCard, setModalCard] = useState<ConfirmationCard | null>(null);
  const [processingStep, setProcessingStep] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function toggle(next: boolean) { setOpen(next); if (next) setUnread(0); }
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  useEffect(() => { const log = logRef.current; if (log) log.scrollTop = log.scrollHeight; }, [messages, typing, open]);
  useEffect(() => {
    if (!typing) {
      setProcessingStep(0);
      return undefined;
    }
    const timer = window.setInterval(() => setProcessingStep((step) => (step + 1) % processingSteps.length), 1200);
    return () => window.clearInterval(timer);
  }, [typing]);

  useEffect(() => {
    if (!open || isGuest || historyLoaded) return;
    let cancelled = false;
    api<{ messages: Array<{ role: 'user' | 'assistant'; content: string }> }>('/assistant/history')
      .then((response) => {
        if (cancelled) return;
        const restored: Message[] = (response.messages ?? []).map((item) => ({
          from: item.role === 'user' ? ('user' as const) : ('bot' as const),
          text: item.content,
        }));
        // Keep the greeting only when there is no prior conversation for this account.
        setMessages(restored.length ? restored : [{ from: 'bot', text: agentGreeting }]);
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setHistoryLoaded(true);
      });
    return () => { cancelled = true; };
  }, [open, isGuest, historyLoaded]);

  async function persistOutcomes(outgoing: string[]) {
    if (isGuest || !outgoing.length) return;
    try {
      await api('/assistant/history', send('POST', { messages: outgoing.map((content) => ({ role: 'assistant' as const, content })) }));
    } catch {
      // Outcome persistence is best-effort; chat still works without it.
    }
  }

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || typing) return;
    const history = isGuest
      ? messages.map((message) => ({ role: message.from === 'user' ? 'user' as const : 'assistant' as const, content: message.text }))
      : undefined;
    setMessages((prev) => [...prev, { from: 'user', text: trimmed }]); setDraft(''); setTyping(true); setError(''); setModalError('');
    try {
      const path = isGuest ? '/assistant/guest' : '/assistant/chat';
      const body = isGuest ? { message: trimmed, history } : { message: trimmed };
      const response = await api<ChatResponse>(path, send('POST', body));
      setMessages((prev) => [...prev, { from: 'bot', text: response.reply, cards: response.cards, activity: response.activity }]);
      const confirmation = response.cards?.find(isConfirmationCard);
      if (confirmation && (confirmation.state ?? 'pending') === 'pending') {
        setModalCard(confirmation);
        setModalError('');
      }
      if (!open) setUnread((count) => count + 1);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The assistant is temporarily unavailable.';
      setError(message);
      setMessages((prev) => [...prev, { from: 'bot', text: 'I could not reach the hotel assistant right now. Please try again in a moment.' }]);
    } finally { setTyping(false); }
  }

  function updateCardState(intentId: string, state: ConfirmationCard['state']) {
    setMessages((prev) => prev.map((message) => ({
      ...message,
      cards: message.cards?.map((card) => ('intent_id' in card && card.intent_id === intentId ? { ...card, state } : card)),
    })));
  }

  async function confirm(intentId: string) {
    setConfirming(intentId); setModalError(''); setError('');
    try {
      const response = await api<{ reservation: { reservation_reference: string }; action: string; message?: string }>('/assistant/confirm', send('POST', { intent_id: intentId }));
      updateCardState(intentId, 'done');
      const text = response.message
        ?? (response.action === 'book_room'
          ? `Your room is booked. Your reference is ${response.reservation.reservation_reference}.`
          : `Your reservation ${response.reservation.reservation_reference} has been cancelled.`);
      setMessages((prev) => [...prev, { from: 'bot', text }]);
      setModalCard(null);
      setModalError('');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The confirmation could not be completed.';
      setModalError(message);
      setError(message);
      updateCardState(intentId, 'error');
    } finally { setConfirming(null); }
  }

  async function dismiss(intentId: string) {
    updateCardState(intentId, 'cancelled');
    setModalCard(null);
    setModalError('');
    const target = messages.flatMap((message) => message.cards ?? []).find((card) => 'intent_id' in card && card.intent_id === intentId);
    if (target && isConfirmationCard(target)) {
      const outcome = target.type === 'booking_confirmation'
        ? 'Booking confirmation dismissed. No reservation was created.'
        : 'Cancellation confirmation dismissed. No reservation was cancelled.';
      await persistOutcomes([outcome]);
      setMessages((prev) => [...prev, { from: 'bot', text: outcome }]);
    }
  }

  async function clearChat() {
    setModalCard(null);
    setModalError('');
    setError('');
    setConfirming(null);
    if (!isGuest) {
      try { await api('/assistant/history', send('DELETE')); } catch { /* local reset still applies */ }
    }
    setMessages([{ from: 'bot', text: isGuest ? guestGreeting : agentGreeting }]);
    setHistoryLoaded(true);
  }

  const quickReplies = isGuest ? guestQuickReplies : agentQuickReplies;
  const subtitle = isGuest ? 'Hotel information · guest' : 'Live room reservations · customer access';
  const placeholder = isGuest ? 'Ask about hotel information…' : 'Search or manage a room reservation…';
  const footer = isGuest
    ? 'Guest answers use published hotel information only.'
    : 'Live availability is rechecked before a booking is created.';
  const showQuickReplies = messages.length <= 1;

  return <div className="fixed bottom-[26px] right-[26px] z-[80] flex flex-col items-end gap-3.5 max-[900px]:bottom-4 max-[900px]:right-4">
    {modalCard && <ConfirmationModal
      card={modalCard}
      busy={confirming === modalCard.intent_id}
      error={modalError}
      onConfirm={() => void confirm(modalCard.intent_id)}
      onDismiss={() => void dismiss(modalCard.intent_id)}
      onClose={() => { setModalCard(null); setModalError(''); }}
    />}
    {open && <section className="flex h-[570px] w-[380px] max-h-[calc(100vh-120px)] max-w-[calc(100vw-36px)] flex-col overflow-hidden border border-[#d8d2ca] bg-[#ffffff] shadow-[0_26px_60px_rgba(30,45,74,.26)]" aria-label="illu agent hotel assistant">
      <header className="flex items-center gap-3 bg-[#1e2d4a] px-5 py-[17px] text-[#f4f1ec]"><span className="grid h-9 w-9 shrink-0 place-items-center bg-[#b08d57]/30 text-[#f4f1ec]"><Sparkles size={17} /></span><div className="flex min-w-0 flex-1 flex-col leading-[1.35]"><b>illu agent</b><span>{subtitle}</span></div><button className="border-0 bg-transparent p-1 text-[#f4f1ec]/70 hover:text-white" onClick={() => clearChat()} aria-label="Clear chat history" title="Clear chat history"><Trash2 size={15} /></button><button className="border-0 bg-transparent p-1 text-[#f4f1ec]/70 hover:text-white" onClick={() => toggle(false)} aria-label="Close chat"><X size={17} /></button></header>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[#f4f1ec] px-[18px] py-5" ref={logRef} role="log" aria-live="polite">{messages.map((message, index) => <div key={index} className={`max-w-[90%] px-[15px] py-[11px] text-[13px] leading-relaxed ${message.from === 'bot' ? 'self-start border border-[#d8d2ca] bg-[#ffffff] text-[#1e2d4a]' : 'self-end bg-[#1e2d4a] text-[#f4f1ec]'}`}><AssistantText text={message.text} />{message.activity && message.from === 'bot' && <div className="mt-2 border-t border-[#d4c4b0] pt-2 text-[10px] uppercase tracking-[.1em] text-[#5a6578]">illu agent process · {message.activity.join(' · ')}</div>}{message.cards?.map((card, cardIndex) => <CardView key={`${card.type}-${cardIndex}`} card={card} onReview={(confirmation) => { setModalCard(confirmation); setModalError(''); }} onCancel={(intentId) => void dismiss(intentId)} busy={confirming} />)}</div>)}{typing && <div className="flex self-start items-center gap-2 border border-[#d8d2ca] bg-[#ffffff] px-4 py-3 text-xs text-[#5a6578]" aria-label="illu agent is processing"><span>{processingSteps[processingStep]}…</span><span className="flex gap-[3px]"><i /><i /><i /></span></div>}</div>
      {error && <p className="m-0 bg-[#ffffff] px-[18px] py-2 text-xs text-[#b54724]" role="alert">{error}</p>}
      {showQuickReplies && <div className="flex flex-wrap gap-[7px] bg-[#f4f1ec] px-[18px] pb-3.5">{quickReplies.map((reply) => <button key={reply} className="border border-[#b08d57] bg-[#ffffff] px-[13px] py-[7px] text-xs text-[#1e2d4a] hover:bg-[#b08d57] hover:text-white" onClick={() => void ask(reply)}>{reply}</button>)}</div>}
      <form className="flex items-center gap-2 border-t border-[#d8d2ca] bg-[#ffffff] px-3.5 py-3" onSubmit={(event) => { event.preventDefault(); void ask(draft); }}><input className="min-h-11 min-w-0 flex-1 border border-[#d8d2ca] bg-[#ffffff] px-3 py-2 text-sm text-[#1e2d4a] placeholder:text-[#5a6578] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]" ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={placeholder} aria-label="Your message" /><button className="flex h-10 w-10 shrink-0 items-center justify-center border-0 bg-[#b08d57] p-0 text-white disabled:opacity-45" disabled={!draft.trim() || typing} aria-label="Send message"><Send size={16} /></button></form>
      <p className="bg-[#ffffff] pb-[11px] text-center text-xs text-[#5a6578]">{footer}</p>
    </section>}
    {!open && <span className="relative"><button className="relative inline-flex h-12 w-12 items-center justify-center rounded-xl border border-gold bg-gold p-0 text-white shadow-[0_14px_32px_rgba(30,45,74,.24)] transition hover:-translate-y-0.5 hover:bg-[#9a7848]" onClick={() => toggle(true)} aria-expanded={false} aria-label="Open illu agent"><MessageCircle size={20} aria-hidden="true" /></button>{unread > 0 && <span className="absolute -right-2 -top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#f4f1ec] bg-[#1e2d4a] text-xs font-bold text-white">{unread}</span>}</span>}
  </div>;
}
