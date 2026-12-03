// Each validator returns a translation key for the problem, or null when the value is fine.
// These mirror the server's rules (server/src/http/validation.ts) for fast feedback;
// the server remains the authority.

export const MIN_PASSWORD_LENGTH = 8;

export function validateRequired(value: string): string | null {
  return value.trim() ? null : 'validation.required';
}

export function validateEmail(value: string): string | null {
  if (!value.trim()) return 'validation.required';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? null : 'validation.email';
}

export function validateNewPassword(value: string): string | null {
  if (!value) return 'validation.required';
  return value.length >= MIN_PASSWORD_LENGTH ? null : 'validation.passwordLength';
}

/** For a password the user already has: any length was once allowed, so only "not empty". */
export function validateCurrentPassword(value: string): string | null {
  return value ? null : 'validation.required';
}

/** True when no field has an error. */
export function isValid(errors: Record<string, string | null>): boolean {
  return Object.values(errors).every((error) => error === null);
}
