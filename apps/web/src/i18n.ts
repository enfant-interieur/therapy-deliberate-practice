import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import listeningEn from "./locales/en/listening.json";
import listeningFr from "./locales/fr/listening.json";
import registrationEn from "./locales/en/registration.json";
import registrationFr from "./locales/fr/registration.json";
import { registrationLanguage } from "./utils/registration";
import en from "./locales/en/common.json";
import fr from "./locales/fr/common.json";

const detector = new LanguageDetector().addDetector({
  name: "registration",
  lookup: () =>
    typeof window === "undefined"
      ? undefined
      : registrationLanguage(new URL(window.location.href)),
});

i18n
  .use(detector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { common: en, listening: listeningEn, registration: registrationEn },
      fr: { common: fr, listening: listeningFr, registration: registrationFr },
    },
    fallbackLng: "en",
    supportedLngs: ["en", "fr"],
    defaultNS: "common",
    ns: ["common", "listening", "registration"],
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "registration", "navigator"],
      caches: ["localStorage"],
    },
    react: {
      useSuspense: false,
    },
  });

const updateDocumentLanguage = (language?: string) => {
  if (typeof document === "undefined") return;
  document.documentElement.lang = language ?? "en";
};

i18n.on("languageChanged", (language) => {
  updateDocumentLanguage(language);
});

i18n.on("initialized", () => {
  updateDocumentLanguage(i18n.resolvedLanguage ?? i18n.language);
});

updateDocumentLanguage(i18n.resolvedLanguage ?? i18n.language);

export default i18n;
