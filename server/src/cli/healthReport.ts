import type { HealthCheck, ServiceState } from '../health.js';

/** One line of the health-check table. `service` is 'api' or a key of the API's report. */
export interface ServiceRow {
  service: string;
  state: ServiceState;
  /** Where the state came from, in words for the terminal. */
  checked: string;
}

export interface GatherOptions {
  /** Addresses where the API might answer, in the order to try them. */
  apiUrls: string[];
  /** Checks the other services from this process. Used only when no API answers. */
  direct: HealthCheck;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

/** GET <baseUrl>/api/health. Null unless a health report came back (a 503 carries one too). */
async function askApi(
  baseUrl: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<Record<string, ServiceState> | null> {
  try {
    const response = await fetchFn(`${baseUrl}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    const { services } = (await response.json()) as { services?: unknown };
    // A proxy with no API behind it answers too, but not with a report.
    if (typeof services !== 'object' || services === null) return null;
    return Object.fromEntries(
      Object.entries(services).map(([name, state]) => [name, state === 'up' ? 'up' : 'down']),
    );
  } catch {
    return null;
  }
}

/**
 * Finds out which services are up. The API's own report is the best source, because it says
 * what the running app can reach. When no API answers, the other services are checked from
 * here instead, so the table still shows whether one of them is the reason.
 */
export async function gatherHealth({
  apiUrls,
  direct,
  fetchFn = fetch,
  timeoutMs = 3000,
}: GatherOptions): Promise<ServiceRow[]> {
  for (const url of apiUrls) {
    const services = await askApi(url, fetchFn, timeoutMs);
    if (services) {
      return [
        { service: 'api', state: 'up', checked: `answered at ${url}` },
        ...Object.entries(services).map(([service, state]) => ({
          service,
          state,
          checked: 'reported by the API',
        })),
      ];
    }
  }
  const { services } = await direct();
  return [
    { service: 'api', state: 'down', checked: `no answer at ${apiUrls.join(' or ')}` },
    ...Object.entries(services).map(([service, state]) => ({
      service,
      state,
      checked: 'checked directly, using .env',
    })),
  ];
}

export function anyDown(rows: ServiceRow[]): boolean {
  return rows.some((row) => row.state === 'down');
}

const HEADINGS = ['Service', 'State', 'How it was checked'];

/**
 * Plain-text table for the terminal, then one line saying what is unavailable and how to
 * start each of those. `names` and `fixes` are keyed like the rows; a service missing from
 * `names` is shown under its key.
 */
export function formatHealthReport(
  rows: ServiceRow[],
  names: Record<string, string>,
  fixes: Record<string, string>,
): string {
  const name = (row: ServiceRow) => names[row.service] ?? row.service;
  // DOWN in capitals so it stands out without colour.
  const cells = rows.map((row) => [name(row), row.state === 'up' ? 'up' : 'DOWN', row.checked]);
  const widths = HEADINGS.map((heading, column) =>
    Math.max(heading.length, ...cells.map((row) => row[column]!.length)),
  );
  const line = (row: string[]) =>
    row.map((cell, column) => cell.padEnd(widths[column]!)).join('  ').trimEnd();

  const down = rows.filter((row) => row.state === 'down');
  const summary =
    down.length === 0
      ? ['All services are up.']
      : [
          `Unavailable: ${down.map(name).join(', ')}.`,
          ...down
            .filter((row) => fixes[row.service])
            .map((row) => `${name(row)}: ${fixes[row.service]}`),
        ];

  return [
    line(HEADINGS),
    line(widths.map((width) => '-'.repeat(width))),
    ...cells.map(line),
    '',
    ...summary,
  ].join('\n');
}
