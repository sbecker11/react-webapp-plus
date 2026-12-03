import pg from 'pg';

/**
 * The one capability the repositories need. Both a pool and a transaction client satisfy it,
 * so the same repository function works inside or outside a transaction.
 */
export interface Queryable {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<R>>;
}

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString });
  // When the database stops or restarts, it closes the pool's idle connections and each one
  // reports an error here. Node ends the process on an 'error' event nobody listens for, so
  // without this handler a database restart would take the API down with it. The pool has
  // already discarded the broken connection and opens a new one on the next query.
  pool.on('error', (error) => {
    console.error(`Lost a database connection: ${error.message}`);
  });
  return pool;
}

/** Runs `fn` in a transaction: commits if it resolves, rolls back if it throws. */
export async function withTransaction<T>(
  pool: pg.Pool,
  fn: (tx: Queryable) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** PostgreSQL error code 23505: a UNIQUE constraint was violated. */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/** Node's codes for "nothing answered at that address". */
const NO_ANSWER = new Set(['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH']);

/**
 * True when a query failed because no database answered at all: it is stopped, or the
 * address is wrong. `localhost` is two addresses, so Node reports one error that holds an
 * error per address, and some callers wrap a failure as a `cause`; both are looked into.
 */
export function isDatabaseUnreachable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, errors, cause } = error as { code?: unknown; errors?: unknown; cause?: unknown };
  return (
    (typeof code === 'string' && NO_ANSWER.has(code)) ||
    (Array.isArray(errors) && errors.some(isDatabaseUnreachable)) ||
    isDatabaseUnreachable(cause)
  );
}

/** The "host:port" of a connection string, for messages. Never the user name or password. */
export function databaseAddress(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    return `${url.hostname}:${url.port || 5432}`;
  } catch {
    return 'the configured address';
  }
}

/** PostgreSQL's codes for "a server answered, but would not let this connection in". */
const TURNED_DOWN = new Set([
  '28P01', // wrong password
  '28000', // no such user, or that user may not connect
  '3D000', // no database of that name
]);

/**
 * One or two sentences on why the first connection failed and what to do about it, or null
 * when the failure is something else (and should be shown as it is).
 *
 * Two cases: nothing answered, or a PostgreSQL answered and turned the connection down.
 * The second usually means another project's database has taken the port.
 */
export function describeConnectionFailure(
  error: unknown,
  connectionString: string,
  startCommand: string,
): string | null {
  const address = databaseAddress(connectionString);
  if (isDatabaseUnreachable(error)) {
    return `no database answered at ${address}. Start it with \`${startCommand}\`.`;
  }
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && TURNED_DOWN.has(code)) {
    return (
      `the PostgreSQL at ${address} turned the connection down (${String(message)}). ` +
      `It may belong to another project that is using the same port: stop that one, ` +
      `then start this project's with \`${startCommand}\`.`
    );
  }
  return null;
}
