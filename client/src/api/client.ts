import i18n from '../i18n';

/** A failed API call. `code` is the server's error code, which maps to an `errors.*` translation. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(status: number, code: string, fields?: Record<string, string>) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type TroubleListener = () => void;
let troubleListener: TroubleListener | null = null;

/**
 * Registers the one listener told whenever a call fails in a way that points at the server
 * rather than at the request: no answer at all, or a 5xx. Returns a function that removes it.
 */
export function onServerTrouble(listener: TroubleListener): () => void {
  troubleListener = listener;
  return () => {
    if (troubleListener === listener) troubleListener = null;
  };
}

/** Calls the JSON API. Resolves with the body, or rejects with an ApiError. */
export async function api<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  const hasBody = options.body !== undefined;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    troubleListener?.();
    throw new ApiError(0, 'network');
  }
  if (response.status >= 500) troubleListener?.();

  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as { error?: { code?: string; fields?: Record<string, string> } } | null)?.error;
    throw new ApiError(response.status, error?.code ?? 'unknown', error?.fields);
  }
  return data as T;
}

/** The translation key for any thrown value, falling back to a generic message. */
export function errorKey(error: unknown): string {
  const key = `errors.${error instanceof ApiError ? error.code : 'unknown'}`;
  return i18n.exists(key) ? key : 'errors.unknown';
}
