import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { alice, createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

describe('registration', () => {
  it('creates the account, signs the user in, and never returns the password', async () => {
    const browser = ctx.browser();
    const res = await browser.post('/api/auth/register').send(alice);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: alice.email,
      displayName: alice.displayName,
      locale: 'en',
      hasPassword: true,
      googleLinked: false,
    });
    expect(JSON.stringify(res.body)).not.toContain(alice.password);
    expect(res.headers['set-cookie']?.[0]).toMatch(/^sid=.+HttpOnly/i);

    const me = await browser.get('/api/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(alice.email);
  });

  it('stores a hash, not the password', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    const { rows } = await ctx.pool.query('SELECT password_hash FROM users');
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(rows[0].password_hash).not.toContain(alice.password);
  });

  it('treats email as case-insensitive and rejects a duplicate', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    const res = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ ...alice, email: 'ALICE@Example.test' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('rejects bad input and names the fields', async () => {
    const res = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short', displayName: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['displayName', 'email', 'password']);
  });
});

describe('login and logout', () => {
  beforeEach(async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
  });

  it('signs in with the right password', async () => {
    const browser = ctx.browser();
    const res = await browser
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password });

    expect(res.status).toBe(200);
    expect((await browser.get('/api/me')).status).toBe(200);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const wrongPassword = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'wrong-password' });
    const unknownEmail = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.test', password: alice.password });

    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('invalid_credentials');
    }
  });

  it('ends the session on logout', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/login').send({ email: alice.email, password: alice.password });

    expect((await browser.post('/api/auth/logout')).status).toBe(204);
    expect((await browser.get('/api/me')).status).toBe(401);
  });
});

describe('profile', () => {
  it('requires a session', async () => {
    const res = await ctx.browser().get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
  });

  it('updates display name and language', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({ displayName: 'Alicia', locale: 'es' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ displayName: 'Alicia', locale: 'es' });
  });

  it('rejects an unsupported language', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({ locale: 'xx' });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('locale');
  });
});
