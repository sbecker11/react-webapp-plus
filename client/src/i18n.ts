import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import es from './locales/es.json';

/**
 * Every string the user sees comes from src/locales/<lang>.json — never a literal in a component.
 * To add a language: add its JSON file, list it here, and add it to SUPPORTED_LOCALES on the
 * server (server/src/services/auth.ts) plus the email templates (server/src/mail/mailer.ts).
 */
export const SUPPORTED_LOCALES = ['en', 'es'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, es: { translation: es } },
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LOCALES,
    // "es-MX" from the browser resolves to "es".
    load: 'languageOnly',
    // React already escapes rendered text.
    interpolation: { escapeValue: false },
    // First visit follows the browser; an explicit choice is remembered.
    detection: { order: ['localStorage', 'navigator'], caches: ['localStorage'] },
  });

function syncDocumentLanguage(): void {
  document.documentElement.lang = currentLocale();
}
i18n.on('languageChanged', syncDocumentLanguage);
syncDocumentLanguage();

export function currentLocale(): Locale {
  const resolved = i18n.resolvedLanguage;
  return (SUPPORTED_LOCALES as readonly string[]).includes(resolved ?? '') ? (resolved as Locale) : 'en';
}

export default i18n;
