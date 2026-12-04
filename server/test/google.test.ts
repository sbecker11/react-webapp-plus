import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { alice, createTestContext, resetTokenFrom, type TestContext } from './helpers.js';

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

  it('will not change the name, email or password of a Google account', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    const browser = ctx.browser();
    await signIn('token-1', browser);

    for (const change of [
      { displayName: 'Alicia' },
      { displayName: 'Alicia', currentPassword: 'anything' },
      // A request for a new email or password is malformed without a current password.
      { email: 'mallory@example.test', currentPassword: 'anything' },
      { newPassword: 'a-brand-new-password', currentPassword: 'anything' },
    ]) {
      const res = await browser.patch('/api/me').send(change);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('managed_by_google');
    }
    expect((await browser.get('/api/me')).body.user).toMatchObject({
      displayName: 'Alice G.',
      email: 'alice@example.test',
      hasPassword: false,
    });
  });

  it('still lets a Google account change its language, also when the saved name comes along', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    const browser = ctx.browser();
    await signIn('token-1', browser);

    const res = await browser.patch('/api/me').send({ displayName: 'Alice G.', locale: 'es' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ displayName: 'Alice G.', locale: 'es' });
  });

  it('takes the page theme when it creates the account, and keeps the saved one after that', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    ctx.googleAccounts.set('token-2', googleAlice);
    const browser = ctx.browser();

    const created = await browser.post('/api/auth/google').send({ credential: 'token-1', theme: 'light' });
    expect(created.body.user.theme).toBe('light');

    // A Google account may change its theme: it is a preference, not Google's.
    const changed = await browser.patch('/api/me').send({ theme: 'dark' });
    expect(changed.status).toBe(200);

    // Signing in from a page that shows the light theme does not change the account.
    const again = await ctx.browser().post('/api/auth/google').send({ credential: 'token-2', theme: 'light' });
    expect(again.body.user.theme).toBe('dark');
  });

  it('copies the name and email from Google again at each sign-in', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    ctx.googleAccounts.set('token-2', { ...googleAlice, name: 'Alice Garcia', email: 'alice.garcia@example.test' });

    const first = await signIn('token-1');
    const second = await signIn('token-2');

    expect(second.status).toBe(200);
    expect(second.body.user).toMatchObject({
      id: first.body.user.id,
      displayName: 'Alice Garcia',
      email: 'alice.garcia@example.test',
    });
  });

  it('keeps the old email when the new one from Google belongs to another account here', async () => {
    await ctx.browser().post('/api/auth/register').send({ ...alice, email: 'taken@example.test' });
    ctx.googleAccounts.set('token-1', googleAlice);
    ctx.googleAccounts.set('token-2', { ...googleAlice, name: 'Alice Garcia', email: 'taken@example.test' });

    const first = await signIn('token-1');
    const second = await signIn('token-2');

    expect(second.status).toBe(200);
    expect(second.body.user).toMatchObject({
      id: first.body.user.id,
      displayName: 'Alice Garcia',
      email: 'alice@example.test',
    });
  });

  it('takes the Google name when it links to an existing password account', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    ctx.googleAccounts.set('token-1', googleAlice);

    const res = await signIn('token-1');

    expect(res.body.user).toMatchObject({ displayName: 'Alice G.', email: 'alice@example.test' });
  });

  it('sends no reset link for a Google account, and answers as for any other email', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    await signIn('token-1');

    const res = await ctx.browser().post('/api/auth/password-reset/request').send({ email: 'alice@example.test' });
    const unknown = await ctx.browser().post('/api/auth/password-reset/request').send({ email: 'nobody@example.test' });

    expect(res.status).toBe(unknown.status);
    expect(res.body).toEqual(unknown.body);
    expect(ctx.outbox).toHaveLength(0);
  });

  it('retires a reset link sent before the account was linked to Google', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    await ctx.browser().post('/api/auth/password-reset/request').send({ email: alice.email });
    const token = resetTokenFrom(ctx.outbox[0]!);
    ctx.googleAccounts.set('token-1', googleAlice);
    await signIn('token-1');

    const res = await ctx
      .browser()
      .post('/api/auth/password-reset/confirm')
      .send({ token, password: 'a-brand-new-password' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('reset_token_invalid');
    const { rows } = await ctx.pool.query('SELECT password_hash FROM users');
    expect(rows[0].password_hash).toBeNull();
  });

  it('drops a password left on a Google account from before, at its next Google sign-in', async () => {
    ctx.googleAccounts.set('token-1', googleAlice);
    ctx.googleAccounts.set('token-2', googleAlice);
    await signIn('token-1');
    await ctx.pool.query("UPDATE users SET password_hash = 'left-over-hash'");

    const res = await signIn('token-2');

    expect(res.body.user).toMatchObject({ hasPassword: false, googleLinked: true });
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
