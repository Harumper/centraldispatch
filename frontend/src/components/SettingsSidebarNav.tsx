// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — the contextual sidebar: inside /settings the single sidebar shows the settings sections
 * instead of the main navigation (no second rail). The active section UNFOLDS its sub-sections (accordion: one
 * at a time), each a short view. The settings entry becomes a back arrow to the last page visited outside the
 * settings (dashboard fallback); a search on top filters sections and sub-sections (a sub-section match
 * unfolds its section to show where it is).
 */
import { useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useFeatures } from '../hooks/useFeatures';
import { SETTINGS_GROUPS, sectionLabelKey, settingsPath, subsectionLabelKey, subsectionPath, visibleSections, type SettingsSectionKey } from '../lib/settingsSections';
import { DNS_CREDENTIALS_PATH } from '../lib/dnsCredentialsPaths';
import { settingsReturnPath } from '../lib/settingsReturn';

const LINK = 'flex items-center px-4 py-2 rounded-lg transition-colors';
const IDLE = 'text-content-secondary hover:bg-surface-tertiary hover:text-content-primary';
const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export default function SettingsSidebarNav() {
  const { t } = useTranslation(['settings', 'nav']);
  const features = useFeatures();
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const sections = visibleSections(features, query, (k) => t(k));
  // Lot 5's DNS credentials sub-page belongs to Certificates → Emission.
  const activeSub = (key: SettingsSectionKey, sub: string) => under(pathname, subsectionPath(key, sub))
    || (key === 'certificates' && sub === 'emission' && under(pathname, DNS_CREDENTIALS_PATH));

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
            {items.map(({ key, icon: Icon, shownSubsections, matchedBySubsection }) => {
              const active = under(pathname, settingsPath(key));
              const unfolded = shownSubsections.length > 0 && (active || (query.trim() !== '' && matchedBySubsection));
              return (
                <div key={key}>
                  <NavLink to={settingsPath(key)} data-testid={`settings-nav-${key}`} aria-expanded={shownSubsections.length > 0 ? unfolded : undefined}
                    className={`${LINK} ${active ? (unfolded ? 'text-content-primary font-medium' : 'bg-primary-600 text-content-primary') : IDLE}`}>
                    <Icon className="h-5 w-5 mr-3" />
                    {t(sectionLabelKey(key))}
                  </NavLink>
                  {unfolded && (
                    <ul className="mt-0.5 mb-1 ml-6 pl-3 border-l border-border space-y-0.5" data-testid={`settings-subnav-${key}`}>
                      {shownSubsections.map((sub) => (
                        <li key={sub.key}>
                          <Link to={subsectionPath(key, sub.key)} data-testid={`settings-nav-${key}-${sub.key}`} aria-current={activeSub(key, sub.key) ? 'page' : undefined}
                            className={`block px-3 py-1.5 rounded-lg text-sm transition-colors ${activeSub(key, sub.key) ? 'bg-primary-600 text-content-primary' : IDLE}`}>
                            {t(subsectionLabelKey(key, sub))}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
