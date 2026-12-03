import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { alice, createTestContext, resetTokenFrom, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => {
  await ctx.reset();
  await ctx.browser().post('/api/auth/register').send(alice);
});
afterAll(() => ctx.close());

const NEW_PASSWORD = 'a-brand-new-password';

async function requestReset(email = alice.email) {
  return ctx.browser().post('/api/auth/password-reset/request').send({ email });
}

describe('password reset', () => {
  it('emails a link, and the link sets a new password', async () => {
    expect((await requestReset()).status).toBe(204);
    expect(ctx.outbox).toHaveLength(1);
    expect(ctx.outbox[0]!.to).toBe(alice.email);

    const token = resetTokenFrom(ctx.outbox[0]!);
    const confirm = await ctx
      .browser()
      .post('/api/auth/password-reset/confirm')
      .send({ token, password: NEW_PASSWORD });
    expect(confirm.status).toBe(204);

    const oldLogin = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password });
    const newLogin = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: NEW_PASSWORD });
    expect(oldLogin.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });

  it('responds identically for an unknown email and sends nothing', async () => {
    const res = await requestReset('nobody@example.test');
    expect(res.status).toBe(204);
    expect(ctx.outbox).toHaveLength(0);
  });

  it('writes the email in the user’s language', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/login').send({ email: alice.email, password: alice.password });
    await browser.patch('/api/me').send({ locale: 'es' });

    await requestReset();

    expect(ctx.outbox[0]!.subject).toBe('Restablece tu contraseña');
  });

  it('lets a link be used only once', async () => {
    await requestReset();
    const token = resetTokenFrom(ctx.outbox[0]!);
    const confirm = () =>
      ctx.browser().post('/api/auth/password-reset/confirm').send({ token, password: NEW_PASSWORD });

    expect((await confirm()).status).toBe(204);
    const second = await confirm();
    expect(second.status).toBe(400);
    expect(second.body.error.code).toBe('reset_token_invalid');
  });

  it('rejects an expired link and leaves the password alone', async () => {
    await requestReset();
    const token = resetTokenFrom(ctx.outbox[0]!);
    await ctx.pool.query("UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute'");

    const res = await ctx
      .browser()
      .post('/api/auth/password-reset/confirm')
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    const login = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password });
    expect(login.status).toBe(200);
  });

  it('makes an older link stop working when a newer one is requested', async () => {
    await requestReset();
    await requestReset();
    const [older, newer] = ctx.outbox.map(resetTokenFrom);
    const confirm = (token: string) =>
      ctx.browser().post('/api/auth/password-reset/confirm').send({ token, password: NEW_PASSWORD });

    expect((await confirm(older!)).status).toBe(400);
    expect((await confirm(newer!)).status).toBe(204);
  });

  it('signs out every existing session', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/login').send({ email: alice.email, password: alice.password });
    expect((await browser.get('/api/me')).status).toBe(200);

    await requestReset();
    await ctx
      .browser()
      .post('/api/auth/password-reset/confirm')
      .send({ token: resetTokenFrom(ctx.outbox[0]!), password: NEW_PASSWORD });

    expect((await browser.get('/api/me')).status).toBe(401);
  });

  it('makes a link already sent stop working once the email is changed from the profile', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/login').send({ email: alice.email, password: alice.password });
    await requestReset();
    const token = resetTokenFrom(ctx.outbox[0]!);

    // The link went to the old address. Whoever reads that inbox must not get the account.
    await browser
      .patch('/api/me')
      .send({ email: 'alice.new@example.test', currentPassword: alice.password });

    const confirm = await ctx
      .browser()
      .post('/api/auth/password-reset/confirm')
      .send({ token, password: NEW_PASSWORD });
    expect(confirm.status).toBe(400);
    expect(confirm.body.error.code).toBe('reset_token_invalid');
  });
});
