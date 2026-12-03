import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { requireUser } from '../../../middleware/auth.js';
import { route, text, uuid, HttpError } from '../../../shared/utils/http.js';
import { confirmAssistantIntent } from '../services/tools.js';
import { runAssistant } from '../services/agent.js';
import { runGuestAssistant } from '../services/guestAgent.js';
import { appendMessages, clearHistory, loadHistory } from '../services/history.js';

export const assistantRouter = Router();
const assistantLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many assistant requests. Please wait a few minutes and try again.' },
});
const guestLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many assistant requests. Please wait a few minutes and try again.' },
});
const chatSchema = z.object({
  message: text(2000).min(1),
}).strict();
const guestChatSchema = z.object({
  message: text(2000).min(1),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: text(4000) })).max(20).default([]),
}).strict();
// Clients may only append short assistant-side outcome lines (confirm/dismiss), never forge user turns.
const historyAppendSchema = z.object({
  messages: z.array(z.object({ role: z.literal('assistant'), content: text(4000).min(1) })).min(1).max(3),
}).strict();

function requireCustomer(req: import('express').Request) {
  if (!req.user) throw new HttpError(401, 'Please sign in before managing a reservation.');
  if (req.user.role !== 'customer') throw new HttpError(403, 'This assistant is available for customer reservations only.');
  return req.user;
}

assistantRouter.post(
  '/chat',
  assistantLimit,
  route(async (req, res) => {
    const data = chatSchema.parse(req.body);
    const result = await runAssistant({ message: data.message, user: req.user });
    res.json(result);
  }),
);

assistantRouter.get(
  '/history',
  requireUser,
  route(async (req, res) => {
    const account = requireCustomer(req);
    const messages = await loadHistory(account.id);
    res.json({ messages });
  }),
);

assistantRouter.post(
  '/history',
  requireUser,
  route(async (req, res) => {
    const account = requireCustomer(req);
    const data = historyAppendSchema.parse(req.body);
    await appendMessages(account.id, data.messages);
    res.json({ ok: true });
  }),
);

assistantRouter.delete(
  '/history',
  requireUser,
  route(async (req, res) => {
    const account = requireCustomer(req);
    await clearHistory(account.id);
    res.json({ ok: true });
  }),
);

assistantRouter.post(
  '/guest',
  guestLimit,
  route(async (req, res) => {
    const data = guestChatSchema.parse(req.body);
    const result = await runGuestAssistant({ message: data.message, history: data.history });
    res.json(result);
  }),
);

assistantRouter.post(
  '/confirm',
  requireUser,
  route(async (req, res) => {
    const account = requireCustomer(req);
    const data = z.object({ intent_id: uuid }).strict().parse(req.body);
    const result = await confirmAssistantIntent(data.intent_id, account);
    const message = result.action === 'book_room'
      ? `Your room is booked. Your reference is ${result.reservation.reservation_reference}.`
      : `Your reservation ${result.reservation.reservation_reference} has been cancelled.`;
    // Replay-safe: only store the outcome once when the intent is first consumed.
    if (!result.already_processed) {
      await appendMessages(account.id, [{ role: 'assistant', content: message }]);
    }
    res.json({ ok: true, message, ...result });
  }),
);
