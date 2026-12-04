import type { Locale } from '../i18n';
import type { Theme } from '../lib/theme';
import { api, ApiError } from './client';

/** Mirrors the server's User (server/src/repos/users.ts). */
export interface User {
  id: string;
  email: string;
  displayName: string;
  locale: Locale;
  theme: Theme;
  hasPassword: boolean;
  googleLinked: boolean;
  createdAt: string;
}

interface UserResponse {
  user: User;
}

export interface PublicConfig {
  googleClientId: string | null;
}

/** The signed-in user, or null when there is no session. */
export async function fetchCurrentUser(): Promise<User | null> {
  try {
    return (await api<UserResponse>('/me')).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function fetchPublicConfig(): Promise<PublicConfig> {
  return api<PublicConfig>('/config');
}

export async function register(input: {
  email: string;
  password: string;
  displayName: string;
  locale: Locale;
  theme: Theme;
}): Promise<User> {
  return (await api<UserResponse>('/auth/register', { method: 'POST', body: input })).user;
}

export async function login(input: { email: string; password: string }): Promise<User> {
  return (await api<UserResponse>('/auth/login', { method: 'POST', body: input })).user;
}

export async function loginWithGoogle(input: {
  credential: string;
  locale: Locale;
  theme: Theme;
}): Promise<User> {
  return (await api<UserResponse>('/auth/google', { method: 'POST', body: input })).user;
}

export async function logout(): Promise<void> {
  await api<void>('/auth/logout', { method: 'POST' });
}

/** Whatever is left out keeps its saved value. */
export interface ProfileChanges {
  displayName?: string;
  locale?: Locale;
  theme?: Theme;
  email?: string;
  newPassword?: string;
  /** Required by the server whenever email or newPassword is sent. */
  currentPassword?: string;
}

export async function updateProfile(changes: ProfileChanges): Promise<User> {
  return (await api<UserResponse>('/me', { method: 'PATCH', body: changes })).user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await api<void>('/auth/password-reset/request', { method: 'POST', body: { email } });
}

export async function confirmPasswordReset(input: { token: string; password: string }): Promise<void> {
  await api<void>('/auth/password-reset/confirm', { method: 'POST', body: input });
}
