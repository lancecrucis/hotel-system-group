import dotenv from 'dotenv';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: z.url().default('https://localhost:5173'),
  PGHOST: z.string().min(1),
  PGPORT: z.coerce.number().int().min(1).max(65535),
  PGDATABASE: z.string().min(1),
  PGUSER: z.string().min(1),
  PGPASSWORD: z.string().min(1),
  // Email (all optional — defaults to dev console logging)
  EMAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
  EMAIL_FROM: z.string().email().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  APP_BASE_URL: z.string().url().optional(),
  PROPERTY_LEGAL_NAME: z.preprocess(v=>v===''?undefined:v,z.string().trim().min(3).max(200).optional()),
  PRIVACY_CONTACT_EMAIL: z.preprocess(v=>v===''?undefined:v,z.email().optional()),
  PRIVACY_POLICY_URL: z.preprocess(v=>v===''?undefined:v,z.url().optional()),
  SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  MIXROUTE_API_KEY: z.string().min(1).optional(),
  MIXROUTE_BASE_URL: z.url().default('https://api.mixroute.ai/v1'),
  MIXROUTE_MODEL: z.string().min(1).default('deepseek-v4-flash'),
  // Xendit secrets stay on the server.
  XENDIT_SECRET_KEY: z.string().min(1).optional(),
  XENDIT_CALLBACK_TOKEN: z.string().min(1).optional(),
  XENDIT_PAYMENT_CHANNELS: z.string().min(1).optional(),
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
}).superRefine((value, ctx) => {
  if (value.EMAIL_PROVIDER === 'smtp') {
    for (const key of ['EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD'] as const) {
      if (!value[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'Required when EMAIL_PROVIDER=smtp.' });
    }
  }
  if (value.NODE_ENV === 'production') {
    if (value.EMAIL_PROVIDER !== 'smtp')
      ctx.addIssue({ code: 'custom', path: ['EMAIL_PROVIDER'], message: 'Production requires SMTP email delivery.' });
    if (!value.CLIENT_ORIGIN.startsWith('https://'))
      ctx.addIssue({ code: 'custom', path: ['CLIENT_ORIGIN'], message: 'Production client origin must use HTTPS.' });
    if (!value.APP_BASE_URL?.startsWith('https://'))
      ctx.addIssue({ code: 'custom', path: ['APP_BASE_URL'], message: 'Production APP_BASE_URL must use HTTPS.' });
    if (!value.TURNSTILE_SECRET_KEY)
      ctx.addIssue({ code: 'custom', path: ['TURNSTILE_SECRET_KEY'], message: 'Production requires a Cloudflare Turnstile secret key.' });
    if (!value.XENDIT_SECRET_KEY || !value.XENDIT_CALLBACK_TOKEN)
      ctx.addIssue({ code: 'custom', path: ['XENDIT_SECRET_KEY'], message: 'Production requires Xendit credentials and callback token.' });
    if (!value.PROPERTY_LEGAL_NAME || !value.PRIVACY_CONTACT_EMAIL || !value.PRIVACY_POLICY_URL?.startsWith('https://'))
      ctx.addIssue({ code: 'custom', path: ['PRIVACY_POLICY_URL'], message: 'Production requires the legal operator name, privacy contact email, and an HTTPS privacy policy URL.' });
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(
    `Invalid backend environment. Run npm run setup and review backend/.env.\n${z.prettifyError(parsed.error)}`,
  );
}

export const env = parsed.data;
