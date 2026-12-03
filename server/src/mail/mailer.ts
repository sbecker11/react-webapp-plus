import nodemailer from 'nodemailer';
import type { Config } from '../config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** The server depends on this interface, not on SMTP, so tests can capture mail in memory. */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
  /** Rejects when the mail server cannot be reached. Sends nothing. */
  verify(): Promise<void>;
}

export function createSmtpMailer(config: Pick<Config, 'smtp' | 'mailFrom'>): Mailer {
  const { host, port, user, pass } = config.smtp;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user && pass ? { user, pass } : undefined,
    // Give up on an unreachable mail server in seconds, not nodemailer's default two minutes.
    connectionTimeout: 10_000,
  });
  return {
    async send(message) {
      await transport.sendMail({ from: config.mailFrom, ...message });
    },
    async verify() {
      await transport.verify();
    },
  };
}

// Email text is the one place the server holds display strings, because mail is rendered
// server-side. Keep the locale list in step with client/src/locales.
const passwordResetTemplates: Record<string, { subject: string; body: (link: string, minutes: number) => string }> = {
  en: {
    subject: 'Reset your password',
    body: (link, minutes) =>
      `We received a request to reset your password.\n\n` +
      `Open this link to choose a new one (valid for ${minutes} minutes):\n${link}\n\n` +
      `If you did not ask for this, you can ignore this email.`,
  },
  es: {
    subject: 'Restablece tu contraseña',
    body: (link, minutes) =>
      `Recibimos una solicitud para restablecer tu contraseña.\n\n` +
      `Abre este enlace para elegir una nueva (válido durante ${minutes} minutos):\n${link}\n\n` +
      `Si no lo solicitaste, puedes ignorar este correo.`,
  },
};

export function passwordResetEmail(
  locale: string,
  to: string,
  link: string,
  ttlMinutes: number,
): MailMessage {
  const template = passwordResetTemplates[locale] ?? passwordResetTemplates.en!;
  return { to, subject: template.subject, text: template.body(link, ttlMinutes) };
}
