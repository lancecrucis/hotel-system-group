import nodemailer from 'nodemailer';
import type { PoolClient } from 'pg';
import type { Transporter } from 'nodemailer';
import { pool } from '../../../config/database.js';
import { env } from '../../../config/env.js';

export interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let transporter: Transporter | undefined;
function getTransporter() {
  if (env.EMAIL_PROVIDER !== 'smtp') return undefined;
  if (!env.SMTP_HOST || !env.SMTP_PORT || !env.EMAIL_FROM)
    throw new Error('SMTP_HOST, SMTP_PORT, and EMAIL_FROM are required for SMTP delivery.');
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    requireTLS: env.SMTP_PORT !== 465,
    ...(env.SMTP_USER && env.SMTP_PASSWORD
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
      : {}),
  });
  return transporter;
}

export async function enqueueEmail(client: Pick<PoolClient, 'query'>, payload: EmailPayload) {
  await client.query(
    `INSERT INTO email_outbox(recipient,subject,text_body,html_body)
     VALUES($1,$2,$3,$4)`,
    [payload.to, payload.subject, payload.text, payload.html],
  );
}

async function deliver(payload: EmailPayload) {
  if (env.EMAIL_PROVIDER === 'console') {
    const link = payload.text.split('\n').find((line) => /^https?:\/\//.test(line));
    console.log(`[EMAIL] ${payload.subject} → ${payload.to}${link ? `: ${link}` : ''}`);
    return;
  }
  const mailer = getTransporter();
  if (!mailer) throw new Error('Email delivery is not configured.');
  await mailer.sendMail({ from: env.EMAIL_FROM, to: payload.to, subject: payload.subject, text: payload.text, html: payload.html });
}

export async function processEmailOutboxBatch(limit = 10) {
  // Recover jobs claimed by a process that exited before recording delivery.
  await pool.query(
    "UPDATE email_outbox SET status='pending',next_attempt_at=now() WHERE status='sending' AND created_at < now()-interval '15 minutes'",
  );
  let processed = 0;
  for (let i = 0; i < Math.min(Math.max(1, limit), 50); i += 1) {
    const claimed = await pool.query(
      `UPDATE email_outbox SET status='sending',attempts=attempts+1
       WHERE id=(SELECT id FROM email_outbox
                 WHERE status IN ('pending','failed') AND attempts < 8 AND next_attempt_at<=now()
                 ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
       RETURNING id,recipient,subject,text_body,html_body,attempts`,
    );
    const job = claimed.rows[0];
    if (!job) break;
    processed += 1;
    try {
      await deliver({ to: job.recipient, subject: job.subject, text: job.text_body, html: job.html_body });
      await pool.query("UPDATE email_outbox SET status='sent',sent_at=now(),last_error='' WHERE id=$1", [job.id]);
    } catch (error) {
      const attempts = Number(job.attempts);
      const retryable = attempts < 8;
      const waitSeconds = Math.min(3600, 15 * 2 ** Math.min(attempts, 8));
      await pool.query(
        `UPDATE email_outbox SET status=$2,next_attempt_at=now()+($3::integer * interval '1 second'),last_error=$4 WHERE id=$1`,
        [job.id, retryable ? 'failed' : 'failed', retryable ? waitSeconds : 86400, String((error as Error).message).slice(0, 1000)],
      );
      console.error('[EMAIL] Delivery failed:', (error as Error).message);
    }
  }
  return processed;
}

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function verificationEmail(email: string, token: string, firstName?: string): EmailPayload {
  const link = `${env.CLIENT_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
  const greeting = firstName ? `Hi ${firstName},` : 'Hello,';
  const hotel = env.PROPERTY_LEGAL_NAME ?? 'La Illustrada Hotel & Restaurant';
  // Keep the link on its own line: console mode prints the first line that starts with http.
  const text = [
    greeting,
    '',
    `Thanks for signing up with ${hotel}. Click the link below to verify your email and create your account:`,
    link,
    '',
    'This link expires in 1 hour. If you did not sign up, you can ignore this email and no account will be created.',
  ].join('\n');
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f1ec;font-family:Arial,Helvetica,sans-serif;color:#1e2d4a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ec;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #d4c4b0;border-radius:12px;">
        <tr><td style="padding:28px 32px 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#5a6578;">${escapeHtml(hotel)}</td></tr>
        <tr><td style="padding:0 32px;">
          <h1 style="margin:8px 0 16px;font-size:22px;font-weight:600;color:#1e2d4a;">Verify your email</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.6;">Thanks for signing up. Click the button below to confirm your email address. Your account will be created as soon as you do.</p>
          <a href="${link}" style="display:inline-block;background:#1e2d4a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 24px;border-radius:8px;">Verify email and create account</a>
          <p style="margin:24px 0 8px;font-size:13px;line-height:1.6;color:#5a6578;">Button not working? Copy this link into your browser:</p>
          <p style="margin:0 0 24px;font-size:13px;line-height:1.6;word-break:break-all;"><a href="${link}" style="color:#1e2d4a;">${link}</a></p>
        </td></tr>
        <tr><td style="padding:16px 32px 28px;border-top:1px solid #e8ded1;font-size:12px;line-height:1.6;color:#5a6578;">This link expires in 1 hour. If you did not sign up, you can ignore this email and no account will be created.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { to: email, subject: 'Verify your email to create your account', text, html };
}

export function passwordResetEmail(email: string, token: string): EmailPayload {
  const link = `${env.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
  return { to: email, subject: 'Reset your password', text: `Reset your password: ${link}\nThis link expires in 15 minutes.`, html: `<p>Reset your password: <a href="${link}">click here</a></p><p>Expires in 15 minutes.</p>` };
}

export function bookingUpdateEmail(email: string, reference: string, title: string, message: string): EmailPayload {
  return {
    to: email,
    subject: `${title} · ${reference}`,
    text: `${message}\n\nManage your reservation: ${env.CLIENT_ORIGIN}/reservations`,
    html: `<p>${message.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p><p><a href="${env.CLIENT_ORIGIN}/reservations">Manage your reservation</a></p>`,
  };
}
