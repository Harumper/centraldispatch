// SPDX-License-Identifier: AGPL-3.0-or-later
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// English
import enCommon from './en/common.json';
import enNav from './en/nav.json';
import enDashboard from './en/dashboard.json';
import enCanvas from './en/canvas.json';
import enContainers from './en/containers.json';
import enDomains from './en/domains.json';
import enServices from './en/services.json';
import enBackends from './en/backends.json';
import enNotifications from './en/notifications.json';
import enOvh from './en/ovh.json';
import enSettings from './en/settings.json';
import enUsers from './en/users.json';
import enDocs from './en/docs.json';
import enWaf from './en/waf.json';
import enAuth from './en/auth.json';
import enSetup from './en/setup.json';
import enTour from './en/tour.json';
import enCertificates from './en/certificates.json';
import enGlossary from './en/glossary.json';

// French
import frCommon from './fr/common.json';
import frNav from './fr/nav.json';
import frDashboard from './fr/dashboard.json';
import frCanvas from './fr/canvas.json';
import frContainers from './fr/containers.json';
import frDomains from './fr/domains.json';
import frServices from './fr/services.json';
import frBackends from './fr/backends.json';
import frNotifications from './fr/notifications.json';
import frOvh from './fr/ovh.json';
import frSettings from './fr/settings.json';
import frUsers from './fr/users.json';
import frDocs from './fr/docs.json';
import frWaf from './fr/waf.json';
import frAuth from './fr/auth.json';
import frSetup from './fr/setup.json';
import frTour from './fr/tour.json';
import frCertificates from './fr/certificates.json';
import frGlossary from './fr/glossary.json';

// Pro modules (ee/<ns>/i18n/<lang>.json) bring their own namespace — absent in the core edition.
const eeFiles = import.meta.glob('../ee/*/i18n/*.json', { eager: true, import: 'default' }) as Record<string, Record<string, unknown>>;
const eeNamespaces = (lang: 'en' | 'fr') => Object.fromEntries(Object.entries(eeFiles)
  .map(([path, res]) => [path.match(/ee\/([^/]+)\/i18n\/([a-z]+)\.json$/), res] as const)
  .filter(([m]) => m?.[2] === lang)
  .map(([m, res]) => [m![1], res]));

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        common: enCommon,
        nav: enNav,
        dashboard: enDashboard,
        canvas: enCanvas,
        containers: enContainers,
        domains: enDomains,
        services: enServices,
        backends: enBackends,
        notifications: enNotifications,
        ovh: enOvh,
        settings: enSettings,
        users: enUsers,
        docs: enDocs,
        waf: enWaf,
        auth: enAuth,
        setup: enSetup,
        tour: enTour,
        certificates: enCertificates,
        glossary: enGlossary, // lot IA-0a: the TLS house's reference terms, nested by the other namespaces ($t(glossary:…))
        ...eeNamespaces('en'),
      },
      fr: {
        common: frCommon,
        nav: frNav,
        dashboard: frDashboard,
        canvas: frCanvas,
        containers: frContainers,
        domains: frDomains,
        services: frServices,
        backends: frBackends,
        notifications: frNotifications,
        ovh: frOvh,
        settings: frSettings,
        users: frUsers,
        docs: frDocs,
        waf: frWaf,
        auth: frAuth,
        setup: frSetup,
        tour: frTour,
        certificates: frCertificates,
        glossary: frGlossary,
        ...eeNamespaces('fr'),
      },
    },
    defaultNS: 'common',
    fallbackLng: 'en',
    supportedLngs: ['en', 'fr'],
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'i18nextLng',
      caches: ['localStorage'],
    },
  });

export default i18n;
