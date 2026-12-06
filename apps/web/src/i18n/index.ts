import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import th from './locales/th.json';

const savedLang =
  typeof window !== 'undefined' ? window.localStorage.getItem('boardsync_locale') || 'th' : 'th';

void i18n.use(initReactI18next).init({
  resources: {
    th: { translation: th },
    en: { translation: en },
  },
  lng: savedLang === 'en' ? 'en' : 'th',
  fallbackLng: 'th',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
