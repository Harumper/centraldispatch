// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — one section per sub-route `/settings/<key>`, a long one split in short views at
 * `/settings/<key>/<sub>`, navigated from the contextual sidebar (components/SettingsSidebarNav). A bare
 * `/settings`, the historical `?tab=<key>` and `#cert-<key>` links, an unknown section or sub-section all
 * redirect (replace: no dead history entry); entering a section opens its first sub-section.
 */
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SettingsSectionContent from './settings/SettingsSectionContent';
import { useFeatures } from '../hooks/useFeatures';
import {
  isSettingsSection, legacyAnchorSubsection, legacySettingsTarget, sectionLabelKey, sectionOf, settingsPath, settingsTarget,
  subsectionLabelKey, subsectionPath, subtitleKey, tlsSettingsPath, visibleSubsections,
} from '../lib/settingsSections';

export default function Settings() {
  const { t } = useTranslation(['settings']);
  const { section, subsection } = useParams();
  const { search, hash } = useLocation();
  const features = useFeatures();
  if (section === undefined) return <Navigate to={legacySettingsTarget(search)} replace />;
  if (!isSettingsSection(section)) return <Navigate to={settingsTarget(section)} replace />; // lot 2: /settings/account → /account
  // Maison TLS: Certificates is managed in the TLS home. Settings socle: a bare /settings/certificates is an EXPLICIT entry
  // (« managed in TLS / SSL » + links); its former sub-sections and lot 3 #cert-<key> anchors still lead there (no dead link).
  const tlsSub = section === 'certificates' ? subsection ?? legacyAnchorSubsection(section, hash) : null;
  if (tlsSub) return <Navigate to={tlsSettingsPath(tlsSub)} replace />;

  const all = sectionOf(section).subsections ?? [];
  if (all.length === 0 && subsection !== undefined) return <Navigate to={settingsPath(section)} replace />;
  const first = all[0];
  if (first && subsection === undefined) return <Navigate to={subsectionPath(section, legacyAnchorSubsection(section, hash) ?? first.key)} replace />;
  const current = all.find((s) => s.key === subsection);
  if (first && !current) return <Navigate to={subsectionPath(section, first.key)} replace />;
  // A gated sub-section (Pro module off): back to the first one — once the features are known, never on a guess.
  if (current && !visibleSubsections(section, features).includes(current)) {
    return features.ready ? <Navigate to={subsectionPath(section, first.key)} replace /> : null;
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      {/* Settings socle: H1 + its subtitle, no breadcrumb (the sidebar already says where you are) */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-content-primary" data-testid="settings-section-title">
          {t(current ? subsectionLabelKey(section, current) : sectionLabelKey(section))}
        </h1>
        <p className="mt-1 text-sm text-content-secondary" data-testid="settings-section-subtitle">
          {t(subtitleKey(section, current), { defaultValue: t('settings:subtitle') })}
        </p>
      </div>
      {/* Settings socle: the views bring their own cards (SettingsSection); the not-yet-migrated ones keep the former one */}
      <SettingsSectionContent section={section} subsection={current?.key} />
    </div>
  );
}
