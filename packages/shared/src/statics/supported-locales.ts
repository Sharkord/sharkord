export const SUPPORTED_LOCALES = [
  'en',
  'cs',
  'de',
  'es',
  'fr',
  'it',
  'ru',
  'zh',
  'pt-BR',
  'tr'
];

export type TLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: TLocale = 'en';
