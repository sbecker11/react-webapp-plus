import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { formatUserTable } from '../src/cli/userTable.js';
import { listUsers } from '../src/repos/users.js';
import { alice, createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

const bob = { email: 'bob@example.test', password: 'another-good-password', displayName: 'Bob' };

describe('listing users', () => {
  it('returns id, name, email and creation date for every user, oldest first, and nothing else', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    await ctx.browser().post('/api/auth/register').send(bob);

    const rows = await listUsers(ctx.pool);

    expect(rows.map((row) => row.email)).toEqual([alice.email, bob.email]);
    expect(rows[0]).toMatchObject({ display_name: alice.displayName, email: alice.email });
    expect(rows[0]?.created_at).toBeInstanceOf(Date);
    // The id is the users table's primary key, the same one the API reports.
    const { rows: stored } = await ctx.pool.query('SELECT id FROM users WHERE email = $1', [alice.email]);
    expect(rows[0]?.id).toBe(stored[0].id);
    // In particular, no password hash.
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(['created_at', 'display_name', 'email', 'id']);
  });

  it('returns an empty list when there are no users', async () => {
    expect(await listUsers(ctx.pool)).toEqual([]);
  });
});

describe('the users table printed in the terminal', () => {
  const rows = [
    {
      id: '0b9d6c1e-3f52-4a7b-9c0d-1e2f3a4b5c6d',
      display_name: 'Alice Example',
      email: 'alice@example.test',
      created_at: new Date('2026-01-15T09:05:00Z'),
    },
    {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      display_name: 'Bob',
      email: 'bob@example.test',
      created_at: new Date('2026-12-02T21:47:09Z'),
    },
  ];

  it('lines the four columns up under their headings and counts the users', () => {
    expect(formatUserTable(rows)).toBe(
      [
        'ID                                    Name           Email               Created (UTC)',
        '------------------------------------  -------------  ------------------  ----------------',
        '0b9d6c1e-3f52-4a7b-9c0d-1e2f3a4b5c6d  Alice Example  alice@example.test  2026-01-15 09:05',
        'f47ac10b-58cc-4372-a567-0e02b2c3d479  Bob            bob@example.test    2026-12-02 21:47',
        '',
        '2 users',
      ].join('\n'),
    );
  });

  it('says so when there are no users', () => {
    expect(formatUserTable([])).toBe('No users yet.');
  });

  it('uses the singular for one user', () => {
    expect(formatUserTable(rows.slice(0, 1))).toMatch(/\n1 user$/);
  });
});
