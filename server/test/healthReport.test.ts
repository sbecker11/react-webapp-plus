import { describe, expect, it, vi } from 'vitest';
import { anyDown, formatHealthReport, gatherHealth } from '../src/cli/healthReport.js';
import type { HealthReport } from '../src/health.js';

// What `npm run health-check` works out and prints. No database or server is needed:
// the API's answers and the direct checks are both scripted.

const DEV = 'http://localhost:3000';
const DOCKER = 'http://localhost:8080';

type Answer = { status: number; body: unknown } | 'no answer';

/** A fetch that answers per address; an address not listed gets no answer. */
function scriptedFetch(answers: Record<string, Answer>) {
  return vi.fn(async (input: string | URL | Request) => {
    const answer = answers[String(input).replace('/api/health', '')] ?? 'no answer';
    if (answer === 'no answer') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as unknown as typeof fetch;
}

function report(services: HealthReport['services']): HealthReport {
  const down = Object.values(services).includes('down');
  return { status: down ? 'degraded' : 'ok', services };
}

const direct = (services: HealthReport['services']) => vi.fn(async () => report(services));

describe('gathering the health of each service', () => {
  it('uses the API report when the API answers, and checks nothing itself', async () => {
    const directCheck = direct({ database: 'down' });
    const rows = await gatherHealth({
      apiUrls: [DEV],
      direct: directCheck,
      fetchFn: scriptedFetch({
        [DEV]: { status: 200, body: report({ database: 'up', email: 'up' }) },
      }),
    });

    expect(rows).toEqual([
      { service: 'api', state: 'up', checked: `answered at ${DEV}` },
      { service: 'database', state: 'up', checked: 'reported by the API' },
      { service: 'email', state: 'up', checked: 'reported by the API' },
    ]);
    expect(directCheck).not.toHaveBeenCalled();
    expect(anyDown(rows)).toBe(false);
  });

  it('reads the report out of a 503, which is how the API says the database is down', async () => {
    const rows = await gatherHealth({
      apiUrls: [DEV],
      direct: direct({}),
      fetchFn: scriptedFetch({
        [DEV]: { status: 503, body: report({ database: 'down', email: 'up' }) },
      }),
    });

    expect(rows.map((row) => [row.service, row.state])).toEqual([
      ['api', 'up'],
      ['database', 'down'],
      ['email', 'up'],
    ]);
    expect(anyDown(rows)).toBe(true);
  });

  it('moves on to the next address when the first gives no answer', async () => {
    const fetchFn = scriptedFetch({
      [DOCKER]: { status: 200, body: report({ database: 'up' }) },
    });
    const rows = await gatherHealth({ apiUrls: [DEV, DOCKER], direct: direct({}), fetchFn });

    expect(rows[0]).toEqual({ service: 'api', state: 'up', checked: `answered at ${DOCKER}` });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('stops at the first address that answers', async () => {
    const fetchFn = scriptedFetch({
      [DEV]: { status: 200, body: report({ database: 'up' }) },
      [DOCKER]: { status: 200, body: report({ database: 'down' }) },
    });
    const rows = await gatherHealth({ apiUrls: [DEV, DOCKER], direct: direct({}), fetchFn });

    expect(rows[0]!.checked).toBe(`answered at ${DEV}`);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('checks the other services itself when no API answers', async () => {
    const rows = await gatherHealth({
      apiUrls: [DEV, DOCKER],
      direct: direct({ database: 'up', email: 'down' }),
      fetchFn: scriptedFetch({}),
    });

    expect(rows).toEqual([
      { service: 'api', state: 'down', checked: `no answer at ${DEV} or ${DOCKER}` },
      { service: 'database', state: 'up', checked: 'checked directly, using .env' },
      { service: 'email', state: 'down', checked: 'checked directly, using .env' },
    ]);
  });

  it('does not take a proxy error page for the API', async () => {
    // The web server is up but the API behind it is not: an answer, but not a report.
    const rows = await gatherHealth({
      apiUrls: [DOCKER],
      direct: direct({ database: 'up' }),
      fetchFn: scriptedFetch({ [DOCKER]: { status: 502, body: { message: 'Bad Gateway' } } }),
    });

    expect(rows[0]).toMatchObject({ service: 'api', state: 'down' });
  });

  it('does not take a page that is not JSON for the API', async () => {
    const fetchFn = vi.fn(async () => new Response('<html>hello</html>')) as unknown as typeof fetch;
    const rows = await gatherHealth({ apiUrls: [DEV], direct: direct({ database: 'up' }), fetchFn });

    expect(rows[0]).toMatchObject({ service: 'api', state: 'down' });
  });

  it('counts any state other than "up" as down', async () => {
    const rows = await gatherHealth({
      apiUrls: [DEV],
      direct: direct({}),
      fetchFn: scriptedFetch({
        [DEV]: { status: 200, body: { services: { database: 'starting' } } },
      }),
    });

    expect(rows[1]).toMatchObject({ service: 'database', state: 'down' });
  });
});

describe('the printed report', () => {
  const names = { api: 'API server', database: 'Database' };
  const fixes = { api: 'start it with `npm run dev`', database: 'start the database' };

  it('lines the columns up and says so when everything is up', () => {
    const text = formatHealthReport(
      [
        { service: 'api', state: 'up', checked: `answered at ${DEV}` },
        { service: 'database', state: 'up', checked: 'reported by the API' },
      ],
      names,
      fixes,
    );

    expect(text).toBe(
      [
        'Service     State  How it was checked',
        '----------  -----  ---------------------------------',
        `API server  up     answered at ${DEV}`,
        'Database    up     reported by the API',
        '',
        'All services are up.',
      ].join('\n'),
    );
  });

  it('names what is down and how to start each one', () => {
    const text = formatHealthReport(
      [
        { service: 'api', state: 'down', checked: `no answer at ${DEV}` },
        { service: 'database', state: 'down', checked: 'checked directly, using .env' },
      ],
      names,
      fixes,
    );

    expect(text).toContain('API server  DOWN   no answer at');
    expect(text).toContain('Unavailable: API server, Database.');
    expect(text).toContain('API server: start it with `npm run dev`');
    expect(text).toContain('Database: start the database');
    expect(text).not.toContain('All services are up.');
  });

  it('shows a service it has no name for under its key, with no advice', () => {
    const text = formatHealthReport(
      [{ service: 'search', state: 'down', checked: 'reported by the API' }],
      names,
      fixes,
    );

    expect(text).toContain('search   DOWN   reported by the API');
    expect(text.trimEnd().endsWith('Unavailable: search.')).toBe(true);
  });
});
