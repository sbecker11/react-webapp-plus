import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteUserByEmail, listUsers } from '../src/repos/users.js';
import { alice, bob, createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

describe('deleting a user by email', () => {
  it('deletes that user only, and says who it was', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    await ctx.browser().post('/api/auth/register').send(bob);

    const deleted = await deleteUserByEmail(ctx.pool, alice.email);

    expect(deleted).toMatchObject({ email: alice.email, display_name: alice.displayName });
    expect((await listUsers(ctx.pool)).map((user) => user.email)).toEqual([bob.email]);
  });

  it('signs the deleted user out everywhere and frees the email', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    await deleteUserByEmail(ctx.pool, alice.email);

    expect((await browser.get('/api/me')).status).toBe(401);
    const { rows } = await ctx.pool.query('SELECT count(*)::int AS n FROM sessions');
    expect(rows[0].n).toBe(0);
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(401);
    expect((await ctx.browser().post('/api/auth/register').send(alice)).status).toBe(201);
  });

  it('finds the email whatever its capitals or surrounding spaces', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const deleted = await deleteUserByEmail(ctx.pool, `  ${alice.email.toUpperCase()} `);

    expect(deleted?.email).toBe(alice.email);
    expect(await listUsers(ctx.pool)).toEqual([]);
  });

  it('deletes nothing for an unknown email, or for part of one', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    expect(await deleteUserByEmail(ctx.pool, 'nobody@example.test')).toBeNull();
    expect(await deleteUserByEmail(ctx.pool, 'alice')).toBeNull();
    expect(await deleteUserByEmail(ctx.pool, '%')).toBeNull();

    expect(await listUsers(ctx.pool)).toHaveLength(1);
  });
});
