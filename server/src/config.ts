import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// One .env at the repository root is shared by the server and the client.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

/**
 * An env var counts as absent when it is unset, empty ("NAME="), or still the "<...>"
 * placeholder from .env.example. That lets .env.example describe each secret in place
 * while a fresh copy of it still runs with those features off.
 */
const optionalString = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && !/^<.*>$/.test(trimmed) ? trimmed : undefined;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().min(1).default('http://localhost:5173'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(7),
  RESET_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  MAIL_FROM: z.string().min(1).default('React Webapp Starter <no-reply@localhost>'),
  GOOGLE_CLIENT_ID: optionalString,
});

export interface Config {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  /** Browser-facing origin of the app, without a trailing slash. */
  appUrl: string;
  sessionTtlDays: number;
  resetTokenTtlMinutes: number;
  smtp: { host: string; port: number; user?: string; pass?: string };
  mailFrom: string;
  /** Absent means Sign in with Google is switched off. */
  googleClientId?: string;
  /** Session cookie is HTTPS-only in production. */
  cookieSecure: boolean;
  /** Off in tests so they can hit auth endpoints freely. */
  rateLimitAuth: boolean;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  const e = parsed.data;
  return {
    nodeEnv: e.NODE_ENV,
    port: e.API_PORT,
    databaseUrl: e.DATABASE_URL,
    appUrl: e.APP_URL.replace(/\/+$/, ''),
    sessionTtlDays: e.SESSION_TTL_DAYS,
    resetTokenTtlMinutes: e.RESET_TOKEN_TTL_MINUTES,
    smtp: { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER, pass: e.SMTP_PASS },
    mailFrom: e.MAIL_FROM,
    googleClientId: e.GOOGLE_CLIENT_ID,
    cookieSecure: e.NODE_ENV === 'production',
    rateLimitAuth: e.NODE_ENV !== 'test',
  };
}
