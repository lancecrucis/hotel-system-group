import nodemailer from 'nodemailer';
import { env } from '../../../config/env.js';

// Dev: log to console. Production: SMTP when EMAIL_PROVIDER=smtp.

function devLink(kind: string, body: string) {
  if (env.NODE_ENV !== 'production') {
    const match = body.match(/https?:\/\/\S+/);
    console.log(`[EMAIL] ${kind}:`, match?.[0] ?? body);
  }
}

export interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

async function send(payload: EmailPayload) {
  const provider = env.EMAIL_PROVIDER;
  if (!provider || provider === 'console') {
    devLink(payload.subject, payload.text);
    return;
  }
  if (provider === 'smtp') {
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD) {
      throw new Error('SMTP is selected but SMTP_HOST / SMTP_USER / SMTP_PASSWORD are not set.');
    }
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure: (env.SMTP_PORT ?? 587) === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    });
    await transport.sendMail({
      from: env.EMAIL_FROM ?? env.SMTP_USER,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return;
  }
  throw new Error(`Email provider '${provider}' is not yet implemented.`);
}

export function sendVerificationEmail(email: string, token: string) {
  const link = `${env.CLIENT_ORIGIN}/verify-email?token=${token}`;
  return send({
    to: email,
    subject: 'Verify your email',
    text: `Verify your email: ${link}`,
    html: `<p><a href="${link}">Verify your email</a></p>`,
  });
}

export function sendPasswordResetEmail(email: string, token: string) {
  const link = `${env.CLIENT_ORIGIN}/reset-password?token=${token}`;
  return send({
    to: email,
    subject: 'Reset your password',
    text: `Reset your password: ${link}\nThis link expires in 15 minutes.`,
    html: `<p>Reset your password: <a href="${link}">click here</a></p><p>Expires in 15 minutes.</p>`,
  });
}

export function rateLimitRecent(email: string) {
  // Rate-limit checks happen in the route handlers via DB queries.
  // This signature is a placeholder for future email-provider-level rate limiting.
  void email;
}
