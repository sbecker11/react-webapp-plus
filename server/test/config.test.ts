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
