import { useEffect, useRef, useState } from 'react';
import { X, Send, Check, LoaderCircle } from 'lucide-react';
import { api, send } from '../../../services/client';
import { dateLabel, label, money } from '../../../utils/format';

type RoomCard = { type: 'rooms'; rooms: Array<{ id: string; room_number: string; room_type: string; price_per_night: string; capacity: number; bed_count: number; bed_type: string; breakfast_included: boolean }> };
type Reservation = { reference: string; status: string; room_type?: string; room_number?: string; check_in?: string; check_out?: string; guest_count?: number; total?: string };
type Card =
  | RoomCard
  | { type: 'booking_confirmation'; intent_id: string; expires_at: string; reservation: Reservation; state?: 'pending' | 'done' | 'cancelled' | 'error' }
  | { type: 'cancellation_confirmation'; intent_id: string; expires_at: string; reservation: Reservation; reason: string; state?: 'pending' | 'done' | 'cancelled' | 'error' }
  | { type: 'reservation_status'; reservation: Reservation }
  | { type: 'reservation_list'; reservations: Reservation[] };
type Message = { from: 'bot' | 'user'; text: string; cards?: Card[]; activity?: string[] };
type ChatResponse = { reply: string; cards?: Card[]; activity?: string[] };

const agentGreeting = 'Welcome to LA Illustrada. I can help you search live room availability, prepare a room booking, cancel your room reservation, or check its status.';
const guestGreeting = 'Welcome to LA Illustrada. Ask me about check-in times, dining, payments, and general hotel information.';
const agentQuickReplies = ['What can you help with?', 'Find a room', 'Check my reservation'];
const guestQuickReplies = ['What are the check-in times?', 'How do I book a room?', 'Do you accept card payments?'];
const processingSteps = ['Understanding your request', 'Checking live hotel information', 'Preparing a secure response'];
const ILLU_LOGO = '/images/login%20elements/logo%20girl%20image.png';

function IlluAvatar({ small = false }: { small?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-[#d4c4b0] bg-[#f4f1ec] ${small ? 'h-7 w-7' : 'h-10 w-10'}`}>
      <img className="h-full w-full object-contain" src={ILLU_LOGO} alt="" />
    </span>
  );
}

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

function CardView({ card, onConfirm, onCancel, busy }: { card: Card; onConfirm: (intentId: string) => void; onCancel: (intentId: string) => void; busy: string | null }) {
  if (card.type === 'rooms') return <div className="mt-2 grid gap-2">{card.rooms.length === 0 && <span className="text-xs">No rooms are available for those dates.</span>}{card.rooms.slice(0, 5).map((room) => <div className="border border-[#d4c4b0] bg-[#ffffff] p-2.5" key={room.id}><div className="flex items-start justify-between gap-2"><strong>{room.room_type}</strong><span className="font-sans text-[15px]">{money(room.price_per_night)}</span></div><div className="mt-1 text-xs text-[#5a6578]">Room {room.room_number} · up to {room.capacity} · {room.bed_count} {room.bed_type} bed{room.bed_count === 1 ? '' : 's'}</div>{room.breakfast_included && <div className="mt-1 text-[10px] uppercase tracking-[.12em] text-[#b08d57]">Breakfast included</div>}</div>)}</div>;
  if (card.type === 'booking_confirmation' || card.type === 'cancellation_confirmation') {
    const isBooking = card.type === 'booking_confirmation';
    const state = card.state ?? 'pending';
    return <div className="mt-2 border border-[#d4c4b0] bg-[#ffffff] p-3"><div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-[.12em] text-[#b08d57]"><span>{isBooking ? 'Review room booking' : 'Review cancellation'}</span>{state === 'done' && <Check size={14} aria-label="Completed" />}</div><ReservationDetails reservation={card.reservation} />{!isBooking && <p className="mt-2 text-xs text-[#5a6578]">Reason: {card.reason}</p>}{state === 'pending' && <div className="mt-3 flex gap-2"><button className="flex-1 bg-[#b08d57] px-2 py-2 text-xs font-semibold text-white disabled:opacity-50" disabled={busy === card.intent_id} onClick={() => onConfirm(card.intent_id)}>{busy === card.intent_id ? <LoaderCircle className="mx-auto animate-spin" size={14} /> : isBooking ? 'Confirm booking' : 'Confirm cancellation'}</button><button className="border border-[#b08d57] px-3 py-2 text-xs text-[#b08d57]" disabled={busy === card.intent_id} onClick={() => onCancel(card.intent_id)}>Dismiss</button></div>}{state === 'done' && <p className="mt-2 text-xs text-[#2f6b4f]">Completed successfully.</p>}{state === 'error' && <p className="mt-2 text-xs text-[#b54724]">This confirmation could not be completed. Please start again.</p>}</div>;
  }
  if (card.type === 'reservation_status') return <div className="mt-2 border border-[#d4c4b0] bg-[#ffffff] p-3"><strong>{label(card.reservation.status)}</strong><ReservationDetails reservation={card.reservation} /></div>;
  return <div className="mt-2 grid gap-2">{card.reservations.length === 0 && <span className="text-xs">There are no hotel reservations in your account.</span>}{card.reservations.map((reservation) => <div className="border border-[#d4c4b0] bg-[#ffffff] p-2.5" key={reservation.reference}><strong>{reservation.reference}</strong><span className="ml-2 text-xs">{label(reservation.status)}</span><ReservationDetails reservation={reservation} /></div>)}</div>;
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
        if (cancelled || !response.messages?.length) {
          if (!cancelled) setHistoryLoaded(true);
          return;
        }
        const restored: Message[] = [
          { from: 'bot', text: agentGreeting },
          ...response.messages.map((item) => ({ from: item.role === 'user' ? ('user' as const) : ('bot' as const), text: item.content })),
        ];
        setMessages(restored);
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setHistoryLoaded(true);
      });
    return () => { cancelled = true; };
  }, [open, isGuest, historyLoaded]);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || typing) return;
    const history = isGuest
      ? messages.map((message) => ({ role: message.from === 'user' ? 'user' as const : 'assistant' as const, content: message.text }))
      : undefined;
    setMessages((prev) => [...prev, { from: 'user', text: trimmed }]); setDraft(''); setTyping(true); setError('');
    try {
      const path = isGuest ? '/assistant/guest' : '/assistant/chat';
      const body = isGuest ? { message: trimmed, history } : { message: trimmed };
      const response = await api<ChatResponse>(path, send('POST', body));
      setMessages((prev) => [...prev, { from: 'bot', text: response.reply, cards: response.cards, activity: response.activity }]);
      if (!open) setUnread((count) => count + 1);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The assistant is temporarily unavailable.';
      setError(message);
      setMessages((prev) => [...prev, { from: 'bot', text: 'I could not reach the hotel assistant right now. Please try again in a moment.' }]);
    } finally { setTyping(false); }
  }

  async function confirm(intentId: string) {
    setConfirming(intentId); setError('');
    try {
      const response = await api<{ reservation: { reservation_reference: string }; action: string }>('/assistant/confirm', send('POST', { intent_id: intentId }));
      setMessages((prev) => prev.map((message) => ({ ...message, cards: message.cards?.map((card) => 'intent_id' in card && card.intent_id === intentId ? { ...card, state: 'done' as const } : card) })));
      setMessages((prev) => [...prev, { from: 'bot', text: response.action === 'book_room' ? `Your room is booked. Your reference is ${response.reservation.reservation_reference}.` : `Your reservation ${response.reservation.reservation_reference} has been cancelled.` }]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The confirmation could not be completed.'); setMessages((prev) => prev.map((message) => ({ ...message, cards: message.cards?.map((card) => 'intent_id' in card && card.intent_id === intentId ? { ...card, state: 'error' as const } : card) })));
    } finally { setConfirming(null); }
  }
  function dismiss(intentId: string) { setMessages((prev) => prev.map((message) => ({ ...message, cards: message.cards?.map((card) => 'intent_id' in card && card.intent_id === intentId ? { ...card, state: 'cancelled' as const } : card) }))); }

  const quickReplies = isGuest ? guestQuickReplies : agentQuickReplies;
  const placeholder = isGuest ? 'Ask about hotel information…' : 'Search or manage a room reservation…';
  const footer = isGuest
    ? 'Guest answers use published hotel information only.'
    : 'Live availability is rechecked before a booking is created.';

  return <div className="fixed bottom-[26px] right-[26px] z-[80] flex flex-col items-end gap-3.5 max-[900px]:bottom-4 max-[900px]:right-4">
    {open && <section className="flex h-[570px] w-[380px] max-h-[calc(100vh-120px)] max-w-[calc(100vw-36px)] flex-col overflow-hidden border border-[#d8d2ca] bg-[#ffffff] shadow-[0_26px_60px_rgba(30,45,74,.26)]" aria-label="Illu hotel concierge chat">
      <header className="flex items-center gap-3 bg-[#1e2d4a] px-5 py-[15px] text-[#f4f1ec]"><IlluAvatar /><div className="flex min-w-0 flex-1 flex-col leading-[1.35]"><b className="text-[15px]">Illu</b><span className="text-xs text-[#f4f1ec]/70">{isGuest ? 'Hotel concierge · guest mode' : 'Room concierge · live booking help'}</span></div><button className="border-0 bg-transparent p-1 text-[#f4f1ec]/70 hover:text-white" onClick={() => toggle(false)} aria-label="Close Illu chat"><X size={17} /></button></header>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[#f4f1ec] px-[18px] py-5" ref={logRef} role="log" aria-live="polite">{messages.map((message, index) => <div key={index} className={`flex max-w-[94%] items-end gap-2 ${message.from === 'bot' ? 'self-start' : 'self-end'}`}>{message.from === 'bot' && <IlluAvatar small />}<div className={`min-w-0 px-[15px] py-[11px] text-[13px] leading-relaxed ${message.from === 'bot' ? 'border border-[#d8d2ca] bg-[#ffffff] text-[#1e2d4a]' : 'bg-[#1e2d4a] text-[#f4f1ec]'}`}><AssistantText text={message.text} />{message.activity && message.from === 'bot' && <div className="mt-2 border-t border-[#d4c4b0] pt-2 text-[10px] uppercase tracking-[.1em] text-[#5a6578]">Illu process · {message.activity.join(' · ')}</div>}{message.cards?.map((card, cardIndex) => <CardView key={`${card.type}-${cardIndex}`} card={card} onConfirm={confirm} onCancel={dismiss} busy={confirming} />)}</div></div>)}{typing && <div className="flex self-start items-center gap-2"><IlluAvatar small /><div className="flex items-center gap-2 border border-[#d8d2ca] bg-[#ffffff] px-4 py-3 text-xs text-[#5a6578]" aria-label="Illu is processing"><span>{processingSteps[processingStep]}…</span><span className="flex gap-[3px]"><i /><i /><i /></span></div></div>}</div>
      {error && <p className="m-0 bg-[#ffffff] px-[18px] py-2 text-xs text-[#b54724]" role="alert">{error}</p>}
      {messages.length <= 1 && <div className="flex flex-wrap gap-[7px] bg-[#f4f1ec] px-[18px] pb-3.5">{quickReplies.map((reply) => <button key={reply} className="border border-[#b08d57] bg-[#ffffff] px-[13px] py-[7px] text-xs text-[#1e2d4a] hover:bg-[#b08d57] hover:text-white" onClick={() => void ask(reply)}>{reply}</button>)}</div>}
      <form className="flex items-center gap-2 border-t border-[#d8d2ca] bg-[#ffffff] px-3.5 py-3" onSubmit={(event) => { event.preventDefault(); void ask(draft); }}><input className="min-h-11 min-w-0 flex-1 border border-[#d8d2ca] bg-[#ffffff] px-3 py-2 text-sm text-[#1e2d4a] placeholder:text-[#5a6578] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]" ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={placeholder} aria-label="Your message" /><button className="flex h-10 w-10 shrink-0 items-center justify-center border-0 bg-[#b08d57] p-0 text-white disabled:opacity-45" disabled={!draft.trim() || typing} aria-label="Send message"><Send size={16} /></button></form>
      <p className="bg-[#ffffff] pb-[11px] text-center text-xs text-[#5a6578]">{footer}</p>
    </section>}
    {!open && <span className="relative"><button className="relative inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#f4f1ec] bg-[#b08d57] p-1 shadow-[0_14px_32px_rgba(30,45,74,.24)] transition hover:-translate-y-0.5 hover:bg-[#9a7848]" onClick={() => toggle(true)} aria-expanded={false} aria-label="Open Illu chat"><img className="h-full w-full rounded-full object-contain" src={ILLU_LOGO} alt="" /></button>{unread > 0 && <span className="absolute -right-2 -top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#f4f1ec] bg-[#1e2d4a] text-xs font-bold text-white">{unread}</span>}</span>}
  </div>;
}
