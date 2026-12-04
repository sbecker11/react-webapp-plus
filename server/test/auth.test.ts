import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { alice, bob, createTestContext, type TestContext } from './helpers.js';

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
      theme: 'dark',
      hasPassword: true,
      googleLinked: false,
    });
    expect(JSON.stringify(res.body)).not.toContain(alice.password);
    expect(res.headers['set-cookie']?.[0]).toMatch(/^plus_sid=.+HttpOnly/i);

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

    const res = await browser
      .patch('/api/me')
      .send({ displayName: 'Alicia', locale: 'es', currentPassword: alice.password });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ displayName: 'Alicia', locale: 'es' });
  });

  it('will not change the name without the current password, or with a wrong one', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const without = await browser.patch('/api/me').send({ displayName: 'Mallory' });
    expect(without.status).toBe(403);
    expect(without.body.error.code).toBe('wrong_current_password');

    const wrong = await browser
      .patch('/api/me')
      .send({ displayName: 'Mallory', currentPassword: 'not-the-password' });
    expect(wrong.status).toBe(403);
    expect((await browser.get('/api/me')).body.user.displayName).toBe(alice.displayName);
  });

  it('changes the language without a password, also when the saved name comes along', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const alone = await browser.patch('/api/me').send({ locale: 'es' });
    expect(alone.status).toBe(200);

    // The profile form always sends the name; the saved one is not a change.
    const withName = await browser.patch('/api/me').send({ displayName: alice.displayName, locale: 'en' });
    expect(withName.status).toBe(200);
    expect(withName.body.user).toMatchObject({ displayName: alice.displayName, locale: 'en' });
  });

  it('changes the password when the current one is right', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser
      .patch('/api/me')
      .send({ currentPassword: alice.password, newPassword: 'a-brand-new-password' });

    expect(res.status).toBe(200);
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(401);
    const withNew = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'a-brand-new-password' });
    expect(withNew.status).toBe(200);
  });

  it('refuses a wrong current password and then saves nothing, not even the name', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({
      displayName: 'Mallory',
      currentPassword: 'not-the-password',
      newPassword: 'a-brand-new-password',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('wrong_current_password');
    expect((await browser.get('/api/me')).body.user.displayName).toBe(alice.displayName);
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(200);
  });

  it('needs the current password, and a new one that is long enough', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const noCurrent = await browser.patch('/api/me').send({ newPassword: 'a-brand-new-password' });
    expect(noCurrent.status).toBe(400);
    expect(noCurrent.body.error.fields).toHaveProperty('currentPassword');

    const tooShort = await browser
      .patch('/api/me')
      .send({ currentPassword: alice.password, newPassword: 'short' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error.fields).toHaveProperty('newPassword');
  });

  it('changes the email when the current password is right, and logs in with it afterwards', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser
      .patch('/api/me')
      .send({ email: '  Alice.New@Example.Test ', currentPassword: alice.password });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('alice.new@example.test');
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(401);
    const withNewEmail = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: 'alice.new@example.test', password: alice.password });
    expect(withNewEmail.status).toBe(200);
  });

  it('will not change the email without the current password', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const missing = await browser.patch('/api/me').send({ email: 'mallory@example.test' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields).toHaveProperty('currentPassword');

    const wrong = await browser
      .patch('/api/me')
      .send({ email: 'mallory@example.test', currentPassword: 'not-the-password' });
    expect(wrong.status).toBe(403);
    expect(wrong.body.error.code).toBe('wrong_current_password');

    expect((await browser.get('/api/me')).body.user.email).toBe(alice.email);
  });

  it('refuses an email that belongs to someone else, and then saves nothing', async () => {
    await ctx.browser().post('/api/auth/register').send(bob);
    const laptop = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    const phone = ctx.browser();
    await phone.post('/api/auth/login').send(alice);

    const res = await laptop
      .patch('/api/me')
      .send({ displayName: 'Alicia', email: bob.email, currentPassword: alice.password });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
    const me = (await laptop.get('/api/me')).body.user;
    expect(me).toMatchObject({ email: alice.email, displayName: alice.displayName });
    // Nothing was saved, so the other device was not signed out either.
    expect((await phone.get('/api/me')).status).toBe(200);
  });

  it('signs out other devices on a password or email change, but not the one that made it', async () => {
    for (const change of [{ newPassword: 'a-brand-new-password' }, { email: 'alice.new@example.test' }]) {
      await ctx.reset();
      const laptop = ctx.browser();
      await laptop.post('/api/auth/register').send(alice);
      const phone = ctx.browser();
      await phone.post('/api/auth/login').send(alice);

      await laptop.patch('/api/me').send({ ...change, currentPassword: alice.password });

      expect((await laptop.get('/api/me')).status).toBe(200);
      expect((await phone.get('/api/me')).status).toBe(401);
    }
  });

  it('leaves other devices signed in when only the name or language changes', async () => {
    const laptop = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    const phone = ctx.browser();
    await phone.post('/api/auth/login').send(alice);

    await laptop
      .patch('/api/me')
      .send({ displayName: 'Alicia', locale: 'es', currentPassword: alice.password });

    expect((await phone.get('/api/me')).body.user.displayName).toBe('Alicia');
  });

  it('rejects an unsupported language', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({ locale: 'xx' });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('locale');
  });

  it('gives a new account the theme the page was showing, or dark when it says nothing', async () => {
    const plain = await ctx.browser().post('/api/auth/register').send(alice);
    const light = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ ...alice, email: 'bob@example.test', theme: 'light' });

    expect(plain.body.user.theme).toBe('dark');
    expect(light.body.user.theme).toBe('light');
  });

  it('saves a new theme on the account with a session alone, for every device to pick up', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({ theme: 'light' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ theme: 'light', displayName: alice.displayName });
    // A page reload asks who is signed in: the theme comes with the answer.
    expect((await browser.get('/api/me')).body.user.theme).toBe('light');
    // Another device signing in later gets the saved theme.
    const elsewhere = await ctx.browser().post('/api/auth/login').send({ email: alice.email, password: alice.password });
    expect(elsewhere.body.user.theme).toBe('light');
  });

  it('rejects an unsupported theme', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({ theme: 'sepia' });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('theme');
    expect((await browser.get('/api/me')).body.user.theme).toBe('dark');
  });
});
