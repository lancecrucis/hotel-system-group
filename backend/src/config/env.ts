import dotenv from 'dotenv';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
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
  SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  MIXROUTE_API_KEY: z.string().min(1).optional(),
  MIXROUTE_BASE_URL: z.url().default('https://api.mixroute.ai/v1'),
  MIXROUTE_MODEL: z.string().min(1).default('deepseek-v4-flash'),
  // Xendit (Philippines) — test mode only. Secrets stay on the server.
  XENDIT_SECRET_KEY: z.string().min(1).optional(),
  XENDIT_CALLBACK_TOKEN: z.string().min(1).optional(),
  XENDIT_PAYMENT_CHANNELS: z.string().min(1).optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(
    `Invalid backend environment. Run npm run setup and review backend/.env.\n${z.prettifyError(parsed.error)}`,
  );
}

export const env = parsed.data;
