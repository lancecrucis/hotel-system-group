import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { requireUser, tokenHash } from '../../../middleware/auth.js';
import { HttpError, route, text, date } from '../../../shared/utils/http.js';
import { hashPassword, verifyPassword } from '../services/password.js';
import { enqueueEmail, passwordResetEmail, verificationEmail } from '../services/email.js';
import { transaction } from '../../../shared/utils/transaction.js';

export const authRouter = Router();
const profile = z.object({
  first_name: text(80).min(1),
  last_name: text(80).min(1),
  phone_number: text(20).transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, 'Include a valid country calling code')),
  date_of_birth: date.nullable().optional(),
});

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128)
  .refine((p) => /[A-Z]/.test(p), 'Password must include at least one uppercase letter.')
  .refine((p) => /[a-z]/.test(p), 'Password must include at least one lowercase letter.')
  .refine((p) => /[0-9]/.test(p), 'Password must include at least one digit.')
  .refine((p) => /[^A-Za-z0-9]/.test(p), 'Password must include at least one special character.');

const baseLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});

const strictLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});

const resendLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});

async function session(userId: string, res: import('express').Response, remember = false) {
  const token = randomBytes(32).toString('hex');
  const duration = remember ? 30 : 1;
  await pool.query(
    "INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+($3::integer * interval '1 day'))",
    [tokenHash(token), userId, duration],
  );
  res.cookie('session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    ...(remember ? { maxAge: 30 * 86400000 } : {}),
    path: '/',
  });
}


// -- GET /me --
authRouter.get('/me', (req, res) => {
  res.json({ user: req.user ?? null });
});

// -- POST /register --
authRouter.post(
  '/register',
  baseLimit,
  route(async (req, res) => {
    const data = z
      .object({
        ...profile.shape,
        email: z
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        password: strongPassword,
        confirm_password: z.string(),
        privacy_agreement: z.literal(true, { error: 'Accept the privacy notice to create an account.' }),
      })
      .refine((d) => d.password === d.confirm_password, { message: 'Passwords do not match.', path: ['confirm_password'] })
      .parse(req.body);

    if (data.date_of_birth && data.date_of_birth > new Date().toISOString().slice(0, 10))
      throw new HttpError(400, 'Date of birth cannot be in the future.');

    const existing = await pool.query('SELECT 1 FROM users WHERE email=$1', [data.email]);
    if (existing.rows.length > 0)
      throw new HttpError(409, 'An account with this email already exists.');

    const token = randomBytes(32).toString('hex');
    await transaction(async (c) => {
      const inserted = await c.query(
        `INSERT INTO users(first_name,last_name,email,password_hash,phone_number,date_of_birth,privacy_consented_at)
         VALUES($1,$2,$3,$4,$5,$6,now()) RETURNING id`,
        [data.first_name, data.last_name, data.email, await hashPassword(data.password), data.phone_number, data.date_of_birth ?? null],
      );
      await c.query(
        "INSERT INTO email_verification_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",
        [tokenHash(token), inserted.rows[0].id],
      );
      await enqueueEmail(c, verificationEmail(data.email, token));
    });

    res.status(201).json({
      message: env.EMAIL_PROVIDER === 'console'
        ? 'Account created. Open the demo email below to verify your account.'
        : 'Account created. Check your email for a verification link before making a reservation.',
      ...(env.NODE_ENV !== 'production' && env.EMAIL_PROVIDER === 'console' ? { verify_link: `${env.CLIENT_ORIGIN}/verify-email?token=${token}` } : {}),
      ...(env.NODE_ENV !== 'production' ? { email_delivery: env.EMAIL_PROVIDER } : {}),
    });
  }),
);

// -- POST /login --
authRouter.post(
  '/login',
  baseLimit,
  route(async (req, res) => {
    const data = z
      .object({
        email: z
          .string()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        password: z.string().min(1),
        remember_me: z.boolean().optional(),
      })
      .parse(req.body);

    const result = await pool.query('SELECT * FROM users WHERE email=$1', [data.email]);
    const user = result.rows[0];
    const valid = user
      ? await verifyPassword(data.password, user.password_hash)
      : false;

    if (!user || !valid) throw new HttpError(401, 'Incorrect email or password.');
    if (!user.is_active) throw new HttpError(403, 'This account is deactivated. Contact an administrator.');
    if (user.role === 'customer' && !user.email_verified_at)
      throw new HttpError(403, 'Verify your email before signing in to make or manage reservations.');

    await session(user.id, res, data.remember_me);
    const { password_hash: _password, ...safe } = user;
    res.json({ user: safe });
  }),
);

// -- GET /verify-email --
authRouter.get(
  '/verify-email',
  strictLimit,
  route(async (req, res) => {
    const token = z.string().regex(/^[a-f0-9]{64}$/).parse(req.query.token);
    const hash = tokenHash(token);

    await transaction(async (c) => {
      const record = (await c.query(
        'SELECT user_id,expires_at,used_at FROM email_verification_tokens WHERE token_hash=$1 FOR UPDATE', [hash],
      )).rows[0];
      if (!record) throw new HttpError(400, 'Invalid verification link. Please request a new one.');
      if (record.used_at) throw new HttpError(400, 'This verification link has already been used.');
      if (new Date(record.expires_at) < new Date())
        throw new HttpError(400, 'Verification link has expired. Please request a new one.');
      await c.query('UPDATE users SET email_verified_at=now() WHERE id=$1', [record.user_id]);
      await c.query('UPDATE email_verification_tokens SET used_at=now() WHERE token_hash=$1', [hash]);
    });

    res.json({ message: 'Email verified. You can now log in.' });
  }),
);

// -- POST /resend-verification --
authRouter.post(
  '/resend-verification',
  resendLimit,
  route(async (req, res) => {
    const { email } = z
      .object({ email: z.string().email().max(254).transform((v) => v.toLowerCase()) })
      .parse(req.body);

    const user = (await pool.query('SELECT id,email,email_verified_at FROM users WHERE email=$1', [email])).rows[0];
    if (!user) {
      res.json({ message: env.EMAIL_PROVIDER === 'console'
        ? 'If this account is unverified, a demo verification email is available below.'
        : 'If this email is registered and unverified, a new link has been sent.' });
      return;
    }
    if (user.email_verified_at) {
      res.json({ message: 'This email is already verified. You can log in.' });
      return;
    }

    const recent = await pool.query(
      "SELECT COUNT(*) AS cnt FROM email_verification_tokens WHERE user_id=$1 AND created_at > now()-interval '1 hour'",
      [user.id],
    );
    if (Number(recent.rows[0].cnt) >= 3)
      throw new HttpError(429, 'Too many verification requests. Please try again later.');

    const latest = await pool.query(
      'SELECT created_at FROM email_verification_tokens WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',
      [user.id],
    );
    if (latest.rows[0] && Date.now() - new Date(latest.rows[0].created_at).getTime() < 60_000)
      throw new HttpError(429, 'Please wait 1 minute before requesting another verification email.');

    const verifyToken = randomBytes(32).toString('hex');
    await transaction(async (c) => {
      await c.query('UPDATE email_verification_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [user.id]);
      await c.query(
        "INSERT INTO email_verification_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",
        [tokenHash(verifyToken), user.id],
      );
      await enqueueEmail(c, verificationEmail(user.email, verifyToken));
    });

    res.json({
      message: env.EMAIL_PROVIDER === 'console'
        ? 'If this account is unverified, its demo verification email is shown below.'
        : 'If this email is registered and unverified, a new link has been sent.',
      ...(env.NODE_ENV !== 'production' && env.EMAIL_PROVIDER === 'console' ? { verify_link: `${env.CLIENT_ORIGIN}/verify-email?token=${verifyToken}` } : {}),
      ...(env.NODE_ENV !== 'production' ? { email_delivery: env.EMAIL_PROVIDER } : {}),
    });
  }),
);

// -- POST /forgot-password --
authRouter.post(
  '/forgot-password',
  strictLimit,
  route(async (req, res) => {
    const { email } = z
      .object({ email: z.string().email().max(254).transform((v) => v.toLowerCase()) })
      .parse(req.body);

    const resetResponseMessage = env.EMAIL_PROVIDER === 'console'
      ? 'If this email has an account, a demo reset email is available below.'
      : 'If this email has an account, a reset link has been sent.';

    const user = (await pool.query('SELECT id,email FROM users WHERE email=$1', [email])).rows[0];
    if (!user) {
      res.json({ message: resetResponseMessage });
      return;
    }

    const recent = await pool.query(
      "SELECT COUNT(*) AS cnt FROM password_reset_tokens WHERE user_id=$1 AND created_at > now()-interval '1 hour'",
      [user.id],
    );
    if (Number(recent.rows[0].cnt) >= 3)
      throw new HttpError(429, 'Too many reset requests. Please try again later.');

    const resetToken = randomBytes(32).toString('hex');
    await pool.query('DELETE FROM password_reset_tokens WHERE user_id=$1', [user.id]);
    await pool.query(
      "INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",
      [tokenHash(resetToken), user.id],
    );

    await enqueueEmail(pool, passwordResetEmail(user.email, resetToken));

    res.json({
      message: resetResponseMessage,
      ...(env.NODE_ENV !== 'production' ? { reset_link: `${env.CLIENT_ORIGIN}/reset-password?token=${resetToken}` } : {}),
      ...(env.NODE_ENV !== 'production' ? { email_delivery: env.EMAIL_PROVIDER } : {}),
    });
  }),
);

// -- POST /reset-password --
authRouter.post(
  '/reset-password',
  baseLimit,
  route(async (req, res) => {
    const data = z
      .object({
        token: z.string().min(1).max(128),
        password: strongPassword,
        confirm_password: z.string(),
      })
      .refine((d) => d.password === d.confirm_password, { message: 'Passwords do not match.', path: ['confirm_password'] })
      .parse(req.body);

    const hash = tokenHash(data.token);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const reset = (
        await client.query('SELECT user_id,expires_at,used_at FROM password_reset_tokens WHERE token_hash=$1 FOR UPDATE', [hash])
      ).rows[0];
      if (!reset) throw new HttpError(400, 'Reset link is invalid.');
      if (reset.used_at) throw new HttpError(400, 'This reset link has already been used.');
      if (new Date(reset.expires_at) < new Date()) throw new HttpError(400, 'Reset link has expired.');

      await client.query('UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2', [
        await hashPassword(data.password),
        reset.user_id,
      ]);
      await client.query('UPDATE password_reset_tokens SET used_at=now() WHERE token_hash=$1', [hash]);
      await client.query('DELETE FROM auth_sessions WHERE user_id=$1', [reset.user_id]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    res.json({ message: 'Password updated. All sessions have been revoked. Please log in again.' });
  }),
);


// -- POST /turnstile/verify --

authRouter.post(
  '/turnstile/verify',
  requireUser,
  strictLimit,
  route(async (req, res) => {
    const { token } = z.object({ token: z.string().min(1).max(2048) }).parse(req.body);
    if (!env.TURNSTILE_SECRET_KEY)
      throw new HttpError(503, 'Alternative verification is not configured. Please use face verification.');

    let result: { success?: boolean; hostname?: string };
    try {
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Siteverify unavailable');
      result = await response.json() as typeof result;
    } catch {
      throw new HttpError(502, 'Verification is temporarily unavailable. Please retry or use your camera.');
    }
    const expectedHost = new URL(env.CLIENT_ORIGIN).hostname;
    const testKey = env.TURNSTILE_SECRET_KEY === '1x0000000000000000000000000000000AA';
    if (!result.success || (!testKey && result.hostname !== expectedHost))
      throw new HttpError(400, 'Verification did not pass. Please try again.');
    res.json({ verified: true });
  }),
);

// -- POST /logout --
authRouter.post(
  '/logout',
  route(async (req, res) => {
    const cookieToken = req.headers.cookie?.match(/(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (cookieToken) await pool.query('DELETE FROM auth_sessions WHERE token_hash=$1', [tokenHash(cookieToken)]);
    res.clearCookie('session', { path: '/' });
    res.json({ ok: true });
  }),
);

// -- PATCH /profile --
authRouter.patch(
  '/profile',
  requireUser,
  route(async (req, res) => {
    const data = profile.parse(req.body);
    if (data.date_of_birth && data.date_of_birth > new Date().toISOString().slice(0, 10))
      throw new HttpError(400, 'Date of birth cannot be in the future.');
    const result = await pool.query(
      `UPDATE users SET first_name=$1,last_name=$2,phone_number=$3,date_of_birth=$4,updated_at=now() WHERE id=$5
       RETURNING id,role,first_name,last_name,email,phone_number,date_of_birth,profile_image`,
      [data.first_name, data.last_name, data.phone_number, data.date_of_birth ?? null, req.user!.id],
    );
    res.json({ user: result.rows[0] });
  }),
);
// -- PATCH /profile/photo --
authRouter.patch(
  '/profile/photo',
  requireUser,
  route(async (req, res) => {
    const { profile_image } = z
      .object({
        profile_image: z
          .string()
          .max(900_000)
          .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
          .nullable(),
      })
      .parse(req.body);

    const result = await pool.query(
      `UPDATE users
       SET profile_image=$1,updated_at=now()
       WHERE id=$2
       RETURNING id,role,first_name,last_name,email,phone_number,date_of_birth,profile_image`,
      [profile_image, req.user!.id],
    );

    res.json({ user: result.rows[0] });
  }),
);
