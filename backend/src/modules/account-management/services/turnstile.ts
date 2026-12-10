import { env } from '../../../config/env.js';
import { HttpError } from '../../../shared/utils/http.js';

// Cloudflare's documented always-pass test secret; its responses carry a placeholder hostname.
const TEST_SECRET = '1x0000000000000000000000000000000AA';

/**
 * Checks a Cloudflare Turnstile token with Cloudflare. Tokens are single-use, so the
 * browser must render a fresh widget after any failed request.
 *
 * Without TURNSTILE_SECRET_KEY the check is skipped outside production so local setup
 * keeps working; production refuses to start without it (see config/env.ts).
 */
export async function verifyTurnstile(token: unknown): Promise<void> {
  if (!env.TURNSTILE_SECRET_KEY) {
    if (env.NODE_ENV === 'production') throw new HttpError(503, 'Human verification is not configured.');
    return;
  }
  if (typeof token !== 'string' || !token || token.length > 2048)
    throw new HttpError(400, 'Complete the human verification check, then try again.');

  let result: { success?: boolean; hostname?: string };
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Siteverify unavailable');
    result = (await response.json()) as typeof result;
  } catch {
    throw new HttpError(502, 'Verification is temporarily unavailable. Please try again in a moment.');
  }
  const expectedHost = new URL(env.CLIENT_ORIGIN).hostname;
  if (!result.success || (env.TURNSTILE_SECRET_KEY !== TEST_SECRET && result.hostname !== expectedHost))
    throw new HttpError(400, 'Human verification failed. Please complete the check again.');
}
