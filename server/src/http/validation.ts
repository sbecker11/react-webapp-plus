import { z } from 'zod';
import { AppError } from '../errors.js';
import { SUPPORTED_LOCALES, SUPPORTED_THEMES } from '../services/auth.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(8).max(200);
const displayName = z.string().trim().min(1).max(80);
const locale = z.enum(SUPPORTED_LOCALES);
const theme = z.enum(SUPPORTED_THEMES);

export const registerSchema = z.object({
  email,
  password,
  displayName,
  locale: locale.default('en'),
  theme: theme.default('dark'),
});

export const loginSchema = z.object({
  email,
  // No length rule on login: rules can change, old passwords must still work.
  password: z.string().min(1).max(200),
});

export const googleSchema = z.object({
  credential: z.string().min(1).max(5000),
  locale: locale.default('en'),
  theme: theme.default('dark'),
});

export const resetRequestSchema = z.object({ email });

export const resetConfirmSchema = z.object({
  token: z.string().min(1).max(200),
  password,
});

export const profileSchema = z
  .object({
    displayName: displayName.optional(),
    locale: locale.optional(),
    theme: theme.optional(),
    email: email.optional(),
    newPassword: password.optional(),
    currentPassword: z.string().min(1).max(200).optional(),
  })
  .superRefine((value, ctx) => {
    // Changing how you sign in takes the current password: it proves who is asking.
    const changesSignIn = value.email !== undefined || value.newPassword !== undefined;
    if (changesSignIn && value.currentPassword === undefined) {
      ctx.addIssue({ code: 'custom', path: ['currentPassword'] });
    }
  });

/** Parses a request body or throws a 400 listing which fields were rejected. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= 'invalid';
  }
  throw new AppError(400, 'validation_error', fields);
}
