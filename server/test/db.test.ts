import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPool, databaseAddress, isDatabaseUnreachable } from '../src/db.js';

afterEach(() => vi.restoreAllMocks());

describe('the database pool', () => {
  it('logs a lost idle connection instead of ending the process', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Never connects: a pool opens its first connection on the first query.
    const pool = createPool('postgres://nobody@localhost:1/nowhere');

    // What pg does when the database closes an idle connection. With no listener,
    // Node would throw here, and in the running server that ends the process.
    expect(() => pool.emit('error', new Error('terminating connection'))).not.toThrow();

    expect(logged).toHaveBeenCalledWith('Lost a database connection: terminating connection');
    await pool.end();
  });
});

describe('telling a stopped database from other failures', () => {
  const refused = (address: string) =>
    Object.assign(new Error(`connect ECONNREFUSED ${address}`), { code: 'ECONNREFUSED' });

  it('recognises a refused connection', () => {
    expect(isDatabaseUnreachable(refused('127.0.0.1:5432'))).toBe(true);
  });

  it('recognises it inside the error Node reports for localhost, one per address', () => {
    const both = new AggregateError([refused('::1:5432'), refused('127.0.0.1:5432')]);

    expect(isDatabaseUnreachable(both)).toBe(true);
  });

  it('recognises it when another error carries it as the cause', () => {
    const wrapped = new Error('Migration 001_init.sql failed', { cause: refused('127.0.0.1:5432') });

    expect(isDatabaseUnreachable(wrapped)).toBe(true);
  });

  it.each(['ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH'])('recognises %s', (code) => {
    expect(isDatabaseUnreachable(Object.assign(new Error(code), { code }))).toBe(true);
  });

  it.each([
    ['a wrong password', Object.assign(new Error('password authentication failed'), { code: '28P01' })],
    ['an SQL mistake', Object.assign(new Error('syntax error'), { code: '42601' })],
    ['an error with no code', new Error('something else')],
    ['something that is not an error', 'ECONNREFUSED'],
    ['nothing', undefined],
  ])('does not take %s for it', (_what, error) => {
    expect(isDatabaseUnreachable(error)).toBe(false);
  });
});

describe('the database address shown in messages', () => {
  it('is the host and port, without the user name or password', () => {
    expect(databaseAddress('postgres://app:secret@localhost:5433/basic')).toBe('localhost:5433');
  });

  it('falls back to the standard port when none is given', () => {
    expect(databaseAddress('postgres://app@db.internal/app')).toBe('db.internal:5432');
  });

  it('gives nothing away when the setting is not an address', () => {
    expect(databaseAddress('not an address')).toBe('the configured address');
  });
});
