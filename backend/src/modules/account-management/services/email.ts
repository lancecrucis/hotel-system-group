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
      // School/campus proxies often intercept TLS with a self-signed cert.
      tls: { rejectUnauthorized: false },
    });
    try {
      const info = await transport.sendMail({
        from: env.EMAIL_FROM ?? env.SMTP_USER,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      });
      console.log(`[EMAIL] SMTP sent to ${payload.to}: ${info.response ?? info.messageId}`);
    } catch (error) {
      console.error(`[EMAIL] SMTP FAILED to ${payload.to}:`, error instanceof Error ? error.message : error);
      throw error;
    }
    return;
  }
  throw new Error(`Email provider '${provider}' is not yet implemented.`);
}

export function sendVerificationEmail(email: string, token: string) {
  const link = `${env.CLIENT_ORIGIN}/verify-email?token=${token}`;
  const yesUrl = link;
  const noUrl = `${env.CLIENT_ORIGIN}/verify-email?token=${token}&report=1`;
  return send({
    to: email,
    subject: 'Is this you? Confirm your hotel account',
    text: `Is this you?\n\nSomeone signed up with this email at La Illustrada Hotel.\n\nYES — that's me, verify my email: ${yesUrl}\n\nNO — this is not me: ${noUrl}\n\nIf you did not try to sign up, ignore this message. The link expires in 1 hour.`,
    html: `
      <div style="font-family:Georgia,serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #c5d4f0;background:#ffffff;color:#1e3a5f;border-radius:12px">
        <h1 style="font-size:22px;margin:0 0 12px;color:#1565c0">Is this you?</h1>
        <p style="font-size:15px;line-height:1.5;margin:0 0 16px;color:#37474f">
          Someone tried to create a La Illustrada Hotel account with
          <strong style="color:#1565c0">${email}</strong>.
        </p>
        <p style="font-size:15px;line-height:1.5;margin:0 0 20px;color:#37474f">
          Was this you?
        </p>
        <p style="margin:0 0 12px">
          <a href="${yesUrl}" style="display:inline-block;background:#1565c0;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:bold">
            Yes, that&rsquo;s me
          </a>
        </p>
        <p style="margin:0 0 24px">
          <a href="${noUrl}" style="display:inline-block;border:1px solid #90caf9;color:#1565c0;background:#f5f9ff;text-decoration:none;padding:12px 28px;border-radius:8px">
            No, this isn&rsquo;t me
          </a>
        </p>
        <p style="font-size:13px;color:#78909c;margin:0;border-top:1px solid #e3f2fd;padding-top:12px">
          If you did not try to sign up, you can ignore this email.
          This link expires in 1 hour.
        </p>
      </div>`,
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
