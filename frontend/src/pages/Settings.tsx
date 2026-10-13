// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte, lot 1 — one section per sub-route `/settings/<key>`, navigated from the contextual
 * sidebar (components/SettingsSidebarNav). A bare `/settings`, the historical `?tab=<key>` deep links and an
 * unknown section redirect (replace: no dead history entry) to the right sub-route; the former account tab to `/account` (lot 2).
 */
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SettingsSectionContent from './settings/SettingsSectionContent';
import { isSettingsSection, legacySettingsTarget, sectionLabelKey, settingsTarget } from '../lib/settingsSections';

export default function Settings() {
  const { t } = useTranslation(['settings']);
  const { section } = useParams();
  const { search } = useLocation();
  if (section === undefined) return <Navigate to={legacySettingsTarget(search)} replace />;
  if (!isSettingsSection(section)) return <Navigate to={settingsTarget(section)} replace />; // lot 2: /settings/account → /account

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      <div className="mb-6">
        <p className="text-sm text-content-muted">{t('settings:title')}</p>
        <h1 className="text-2xl font-bold text-content-primary" data-testid="settings-section-title">{t(sectionLabelKey(section))}</h1>
      </div>
      <div className="bg-surface-secondary rounded-xl border border-border p-5 sm:p-8">
        <SettingsSectionContent section={section} />
      </div>
    </div>
  );
}
