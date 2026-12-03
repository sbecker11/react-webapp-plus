/**
 * A back-end service the page can tell apart. 'api' is the API server itself (or whatever
 * proxies to it); the others are reported by the API in GET /api/health.
 */
export const SERVICE_NAMES = ['api', 'database', 'email'] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

/** How long to wait for the health answer before treating the API as unreachable. */
const TIMEOUT_MS = 5000;

/**
 * Asks the API which services are down. Never rejects: no answer, or an answer that is not
 * the API's own report (a proxy's "502 Bad Gateway" page, say), means the API itself is down,
 * and then nothing is known about the services behind it.
 */
export async function fetchUnavailableServices(): Promise<ServiceName[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // The API answers 503 while the database is down; the body still carries the report.
    const response = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
    const data = (await response.json().catch(() => null)) as { services?: unknown } | null;
    const services = data?.services;
    if (typeof services !== 'object' || services === null) return ['api'];
    const states = services as Record<string, unknown>;
    return SERVICE_NAMES.filter((name) => states[name] === 'down');
  } catch {
    return ['api'];
  } finally {
    clearTimeout(timer);
  }
}
