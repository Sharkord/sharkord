import { detectLanguage } from '@sharkord/shared';
import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import cs from './locales/cs/common.json';
import en from './locales/en/common.json';
import es from './locales/es/common.json';
import fr from './locales/fr/common.json';
import it from './locales/it/common.json';
import ptBR from './locales/pt-BR/common.json';
import ru from './locales/ru/common.json';
import tr from './locales/tr/common.json';
import zh from './locales/zh/common.json';

export const i18n = createInstance();

const languages = getLocales().map(({ languageTag }) => languageTag);

i18n
  .use(initReactI18next)
  .init({
    lng: detectLanguage(languages),
    fallbackLng: 'en',
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    resources: {
      cs: { common: cs },
      en: { common: en },
      es: { common: es },
      fr: { common: fr },
      it: { common: it },
      'pt-BR': { common: ptBR },
      ru: { common: ru },
      tr: { common: tr },
      zh: { common: zh }
    }
  })
  .catch(console.error);
