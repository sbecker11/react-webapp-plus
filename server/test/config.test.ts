import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const required = { DATABASE_URL: 'postgres://localhost/example' };

describe('optional secrets in the environment', () => {
  it('treats unset, empty and .env.example placeholder values as not configured', () => {
    for (const notSet of [undefined, '', '   ', '<your Google OAuth client ID>']) {
      const config = loadConfig({
        ...required,
        GOOGLE_CLIENT_ID: notSet,
        SMTP_USER: notSet,
        SMTP_PASS: notSet,
      });

      expect(config.googleClientId).toBeUndefined();
      expect(config.smtp.user).toBeUndefined();
      expect(config.smtp.pass).toBeUndefined();
    }
  });

  it('keeps real values', () => {
    const config = loadConfig({
      ...required,
      GOOGLE_CLIENT_ID: '1234-abc.apps.googleusercontent.com',
      SMTP_USER: 'sender@example.test',
      SMTP_PASS: 'not-a-placeholder',
    });

    expect(config.googleClientId).toBe('1234-abc.apps.googleusercontent.com');
    expect(config.smtp).toMatchObject({ user: 'sender@example.test', pass: 'not-a-placeholder' });
  });
});

describe('session cookie Secure flag', () => {
  it('follows NODE_ENV when COOKIE_SECURE is not set: on in production only', () => {
    expect(loadConfig({ ...required, NODE_ENV: 'production' }).cookieSecure).toBe(true);
    expect(loadConfig({ ...required, NODE_ENV: 'development' }).cookieSecure).toBe(false);
    expect(loadConfig({ ...required, NODE_ENV: 'production', COOKIE_SECURE: '' }).cookieSecure).toBe(true);
  });

  it('can be switched off for a production build served over plain HTTP, and on in development', () => {
    expect(loadConfig({ ...required, NODE_ENV: 'production', COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
    expect(loadConfig({ ...required, NODE_ENV: 'development', COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
  });

  it('rejects anything other than true or false, rather than guessing', () => {
    expect(() => loadConfig({ ...required, COOKIE_SECURE: 'yes' })).toThrow(/COOKIE_SECURE/);
  });
});

describe('trusted proxy hops', () => {
  it('trusts no proxy unless told to, so X-Forwarded-For cannot be spoofed by default', () => {
    expect(loadConfig(required).trustProxy).toBe(0);
  });

  it('reads the number of proxies in front of the API', () => {
    expect(loadConfig({ ...required, TRUST_PROXY: '1' }).trustProxy).toBe(1);
  });

  it('rejects a negative or non-numeric value', () => {
    expect(() => loadConfig({ ...required, TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY/);
    expect(() => loadConfig({ ...required, TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
  });
});
