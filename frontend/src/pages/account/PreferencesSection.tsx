// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte lot 2 — personal preferences (moved out of Settings → General): interface language and theme, this browser only. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const SELECT = 'px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function PreferencesSection() {
  const { t, i18n } = useTranslation(['settings']);
  const [currentTheme, setCurrentTheme] = useState(() => localStorage.getItem('theme') || 'dark');

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:general.language')}</h3>
        <div className="flex items-center justify-between p-4 bg-surface-tertiary rounded-lg">
          <div>
            <p className="text-content-primary font-medium">{t('settings:general.interfaceLanguage')}</p>
            <p className="text-content-secondary text-xs mt-0.5">{t('settings:general.chooseLanguage')}</p>
          </div>
          <select data-testid="pref-language" value={i18n.language?.split('-')[0] || 'en'} onChange={(e) => i18n.changeLanguage(e.target.value)} className={SELECT}>
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:general.theme')}</h3>
        <div className="flex items-center justify-between p-4 bg-surface-tertiary rounded-lg">
          <div>
            <p className="text-content-primary font-medium">{t('settings:general.theme')}</p>
            <p className="text-content-secondary text-xs mt-0.5">{t('settings:general.toggleTheme')}</p>
          </div>
          <select
            data-testid="pref-theme"
            value={currentTheme}
            onChange={(e) => {
              const theme = e.target.value;
              setCurrentTheme(theme);
              localStorage.setItem('theme', theme);
              document.documentElement.className = `theme-${theme}`;
            }}
            className={SELECT}
          >
            <option value="dark">Dark</option>
            <option value="dim">Dim</option>
            <option value="light">Light</option>
          </select>
        </div>
      </div>
    </div>
  );
}
