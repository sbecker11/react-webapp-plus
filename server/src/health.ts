export type ServiceState = 'up' | 'down';

/** What GET /api/health answers. `status` is 'ok' only when every service is up. */
export interface HealthReport {
  status: 'ok' | 'degraded';
  services: Record<string, ServiceState>;
}

export type HealthCheck = () => Promise<HealthReport>;

/**
 * Builds the check behind GET /api/health. Each probe is one cheap round trip to a service
 * the API depends on; a probe that rejects, or takes longer than `timeoutMs`, means "down".
 *
 * The endpoint is public and every open page polls it, so a report is reused for `cacheMs`.
 * That caps the probing at one round per window however many browsers are asking.
 */
export function createHealthCheck(
  probes: Record<string, () => Promise<unknown>>,
  { timeoutMs = 2000, cacheMs = 2000 }: { timeoutMs?: number; cacheMs?: number } = {},
): HealthCheck {
  let cached: { at: number; report: Promise<HealthReport> } | null = null;

  async function probe(run: () => Promise<unknown>): Promise<ServiceState> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
    });
    try {
      await Promise.race([run(), timeout]);
      return 'up';
    } catch {
      return 'down';
    } finally {
      clearTimeout(timer);
    }
  }

  async function checkAll(): Promise<HealthReport> {
    const names = Object.keys(probes);
    const states = await Promise.all(names.map((name) => probe(probes[name]!)));
    const services = Object.fromEntries(names.map((name, i) => [name, states[i]!]));
    return { status: states.every((state) => state === 'up') ? 'ok' : 'degraded', services };
  }

  return () => {
    const now = Date.now();
    if (!cached || now - cached.at >= cacheMs) cached = { at: now, report: checkAll() };
    return cached.report;
  };
}
