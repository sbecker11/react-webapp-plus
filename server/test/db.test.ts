import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPool } from '../src/db.js';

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
