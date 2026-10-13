// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte, lot 1 — the contextual sidebar: inside /settings the single sidebar shows the settings
 * sections instead of the main navigation (no second rail). The settings entry becomes a back arrow to the
 * last page visited outside the settings (dashboard fallback); a search on top filters the sections.
 */
import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useFeatures } from '../hooks/useFeatures';
import { SETTINGS_GROUPS, sectionLabelKey, settingsPath, visibleSections } from '../lib/settingsSections';
import { settingsReturnPath } from '../lib/settingsReturn';

const LINK = 'flex items-center px-4 py-2 rounded-lg transition-colors';
const IDLE = 'text-content-secondary hover:bg-surface-tertiary hover:text-content-primary';

export default function SettingsSidebarNav() {
  const { t } = useTranslation(['settings', 'nav']);
  const features = useFeatures();
  const [query, setQuery] = useState('');
  const sections = visibleSections(features, query, (key) => t(sectionLabelKey(key)));

  return (
    <nav className="flex-1 px-4 py-3 space-y-3 overflow-y-auto" aria-label={t('settings:nav.label')} data-testid="settings-nav">
      <Link to={settingsReturnPath()} className={`${LINK} ${IDLE}`} data-testid="settings-back">
        <ArrowLeftIcon className="h-5 w-5 mr-3" />
        {t('nav:back')}
      </Link>
      <p className="px-4 text-sm font-semibold text-content-primary">{t('settings:title')}</p>
      <label className="relative block">
        <span className="sr-only">{t('settings:nav.search')}</span>
        <MagnifyingGlassIcon className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-content-muted pointer-events-none" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('settings:nav.search')}
          className="w-full pl-9 pr-3 py-1.5 text-sm bg-surface-tertiary border border-border rounded-lg text-content-primary placeholder:text-content-muted focus:outline-none focus:border-primary-500" />
      </label>
      {sections.length === 0 && <p className="px-4 text-sm text-content-muted" role="status">{t('settings:nav.noMatch')}</p>}
      {SETTINGS_GROUPS.map((group) => {
        const items = sections.filter((s) => s.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="space-y-0.5">
            <p className="px-4 pt-1 text-xs uppercase tracking-wide text-content-muted">{t(`settings:nav.groups.${group}`)}</p>
            {items.map(({ key, icon: Icon }) => (
              <NavLink key={key} to={settingsPath(key)} data-testid={`settings-nav-${key}`}
                className={({ isActive }) => `${LINK} ${isActive ? 'bg-primary-600 text-content-primary' : IDLE}`}>
                <Icon className="h-5 w-5 mr-3" />
                {t(sectionLabelKey(key))}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );
}
