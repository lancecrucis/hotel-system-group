import OpenAI from 'openai';
import type { ChatCompletion, ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { env } from '../../../config/env.js';
import { HttpError } from '../../../shared/utils/http.js';
import { formatKnowledgeContext, retrieveKnowledge } from './knowledgeBase.js';
import { REFUSAL_REPLY } from './agent.js';

const guestSystemPrompt = (context: string) => `You are the LA Illustrada hotel information assistant for guests who are not signed in.
Answer only using the hotel information below. Do not invent prices, availability, bookings, or policies.
You have no tools. You cannot search rooms, book, cancel, or check reservations.
If the question is outside the hotel information, or you cannot answer it, reply with exactly this sentence and nothing else: ${REFUSAL_REPLY}
Do not explain why. Do not list capabilities. Do not apologize.

Hotel information:
${context}`;

type Complete = (messages: ChatCompletionMessageParam[]) => Promise<ChatCompletion.Choice>;

async function completeWithMixroute(messages: ChatCompletionMessageParam[]) {
  if (!env.MIXROUTE_API_KEY) throw new HttpError(503, 'The hotel assistant is not configured yet.');
  const client = new OpenAI({ apiKey: env.MIXROUTE_API_KEY, baseURL: env.MIXROUTE_BASE_URL });
  try {
    const response = await client.chat.completions.create({
      model: env.MIXROUTE_MODEL,
      messages,
      temperature: 0.1,
      max_tokens: 600,
    }, { timeout: 15000 });
    if (!response.choices[0]) throw new Error('MixRoute returned no assistant choice.');
    return response.choices[0];
  } catch {
    throw new HttpError(502, 'The hotel assistant is temporarily unavailable. Please try again.');
  }
}

export async function runGuestAssistant(input: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  complete?: Complete;
}) {
  const complete = input.complete ?? completeWithMixroute;
  const chunks = retrieveKnowledge(input.message);
  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: guestSystemPrompt(formatKnowledgeContext(chunks)) },
    ...input.history.slice(-10).map((item) => ({ role: item.role, content: item.content }) satisfies ChatCompletionMessageParam),
    { role: 'user', content: input.message },
  ];
  const choice = await complete(messages);
  const reply = choice.message.content?.trim() || REFUSAL_REPLY;
  return { reply, activity: ['Reading hotel information'] };
}
