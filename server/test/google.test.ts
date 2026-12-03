import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { alice, createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

const googleAlice = {
  sub: 'google-sub-alice',
  email: 'Alice@Example.test',
  emailVerified: true,
  name: 'Alice G.',
};

function signIn(credential: string, browser = ctx.browser()) {
  return browser.post('/api/auth/google').send({ credential });
}

describe('sign in with Google', () => {
  it('registers a new account with no password on first use', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    const browser = ctx.browser();

    const res = await signIn('token-1', browser);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: 'alice@example.test',
      displayName: 'Alice G.',
      hasPassword: false,
      googleLinked: true,
    });
    expect((await browser.get('/api/me')).status).toBe(200);
  });

  it('logs the same Google account into the same user next time', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    ctx.googleAccounts.set('token-2', googleAlice);

    const first = await signIn('token-1');
    const second = await signIn('token-2');

    expect(second.status).toBe(200);
    expect(second.body.user.id).toBe(first.body.user.id);
  });

  it('links to an existing password account, and drops its password and sessions', async () => {
    const earlier = ctx.browser();
    const registered = await earlier.post('/api/auth/register').send(alice);
    ctx.googleAccounts.set('token-1', googleAlice);

    const res = await signIn('token-1');

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(registered.body.user.id);
    expect(res.body.user).toMatchObject({ hasPassword: false, googleLinked: true });
    // Whoever held the earlier session or password no longer has access.
    expect((await earlier.get('/api/me')).status).toBe(401);
    const passwordLogin = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password });
    expect(passwordLogin.status).toBe(401);
  });

  it('cannot change email or password from the profile while the account has no password', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    const browser = ctx.browser();
    await signIn('token-1', browser);

    const res = await browser
      .patch('/api/me')
      .send({ email: 'mallory@example.test', newPassword: 'a-brand-new-password', currentPassword: 'anything' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('wrong_current_password');
    expect((await browser.get('/api/me')).body.user).toMatchObject({
      email: 'alice@example.test',
      hasPassword: false,
    });
  });

  it('rejects a token Google does not vouch for', async () => {
    const res = await signIn('forged-token');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('google_token_invalid');
  });

  it('rejects a Google account whose email is unverified', async () => {
    ctx.googleAccounts.set('token-1', { ...googleAlice, emailVerified: false });

    const res = await signIn('token-1');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('google_email_unverified');
    const { rows } = await ctx.pool.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(0);
  });
});
