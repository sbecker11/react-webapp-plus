import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import type { User } from '../api/auth';
import { AppRoutes } from '../App';
import { AuthProvider } from '../auth/AuthContext';

export const alice: User = {
  id: 'user-1',
  email: 'alice@example.test',
  displayName: 'Alice Example',
  locale: 'en',
  hasPassword: true,
  googleLinked: false,
  createdAt: '2026-01-15T12:00:00.000Z',
};

type Reply = { status: number; body?: unknown };
type Handler = Reply | ((body: unknown) => Reply);

/**
 * Replaces fetch with a scripted server. Keys look like "POST /api/auth/login".
 * Anything not listed answers 404, except the two calls every page makes on load,
 * which default to "signed out" and "Google sign-in off".
 */
export function mockApi(routes: Record<string, Handler> = {}) {
  const all: Record<string, Handler> = {
    'GET /api/me': { status: 401, body: { error: { code: 'unauthenticated' } } },
    'GET /api/config': { status: 200, body: { googleClientId: null } },
    ...routes,
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const handler = all[`${init?.method ?? 'GET'} ${url}`] ?? {
      status: 404,
      body: { error: { code: 'not_found' } },
    };
    const requestBody: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const reply = typeof handler === 'function' ? handler(requestBody) : handler;
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Mounts the whole app at a URL, as main.tsx does but with an in-memory router. */
export function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}
