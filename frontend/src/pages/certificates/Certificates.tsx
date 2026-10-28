// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS (skeleton) — the TLS / SSL page, DOMAIN-FIRST: « By domain » (default) shows each domain's TLS story
 * at a glance and opens its read-only TLS view; « Certificates » is the inventory as it was (lifecycle actions,
 * filters, the failing banner). `?state=` (dashboard deep links) opens the inventory. The GLOBAL TLS settings live in
 * Settings › Certificates: a « Global settings » link here (for whoever sees the settings); the former
 * `?view=settings[&sub=]` redirects there (no dead link). Lot NAV-1: « Machine identities » (Pro: the certificate
 * agents and the DNS-01 broker's identities — TLS operations, not a setting) is the third view, offered to an ADMIN
 * when its module is on (agentsNavVisible); asked by anyone else (or in the core edition) it falls back to « By domain ».
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { LockClosedIcon, Cog6ToothIcon, GlobeAltIcon, DocumentTextIcon, FingerPrintIcon } from '@heroicons/react/24/outline';
import { DataViewHeader, ListPage } from '../../components/DataView';
import { useAuthStore } from '../../stores/authStore';
import TlsDomains from './TlsDomains';
import CertInventory from './CertInventory';
import { certSettingsPath } from '../../lib/settingsSections';
import { agentsNavVisible } from '../../lib/clientNav';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy, isEeAvailable } from '../../eeModules';

const IdentitiesView = eeLazy('agent', 'IdentitiesView');

type View = 'domains' | 'certificates' | 'identities';
const ALL_VIEWS: Array<{ key: View; icon: typeof GlobeAltIcon }> = [
  { key: 'domains', icon: GlobeAltIcon }, { key: 'certificates', icon: DocumentTextIcon }, { key: 'identities', icon: FingerPrintIcon },
];

export default function Certificates() {
  const { t } = useTranslation(['certificates', 'common']);
  const [params, setParams] = useSearchParams();
  // The global settings link for whoever sees Settings (not a client nor a scoped account — the same rule as the menu).
  const canSettings = useAuthStore((s) => s.user?.role !== 'CLIENT' && !s.user?.scoped);
  // Lot NAV-1: the identities tab — an admin, its module on, the Pro code present (never in the core edition)
  const identities = agentsNavVisible(useAuthStore((s) => s.user?.role), useFeatures()) && isEeAvailable('agent');
  const VIEWS = ALL_VIEWS.filter((v) => v.key !== 'identities' || identities);
  const asked = params.get('view');
  // The former « Settings » view: now Settings › Certificates — its sub-view kept (no dead link)
  if (asked === 'settings') return <Navigate to={certSettingsPath(params.get('sub'))} replace />;
  const view: View = params.has('state') ? 'certificates' : VIEWS.some((v) => v.key === asked) ? asked as View : 'domains';
  const choose = (v: View) => setParams(v === 'domains' ? {} : { view: v }, { replace: true });

  return (
    <ListPage>
      <DataViewHeader title={t('title')} subtitle={t('subtitle')} icon={LockClosedIcon} />
      <div role="tablist" aria-label={t('house.views')} className="flex flex-wrap gap-2 mb-4" data-testid="tls-views">
        {VIEWS.map(({ key, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => choose(key)} data-testid={`tls-view-${key}`}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-colors ${view === key ? 'bg-primary-600 text-white' : 'bg-surface-tertiary text-content-secondary hover:text-content-primary'}`}>
            <Icon className="h-4 w-4" />{t(`house.view.${key}`)}
          </button>
        ))}
        {canSettings && (
          <Link to={certSettingsPath(null)} data-testid="tls-global-settings"
            className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm text-link hover:text-link-hover border border-border hover:border-border-secondary transition-colors">
            <Cog6ToothIcon className="h-4 w-4" />{t('house.globalSettings')} →
          </Link>
        )}
      </div>
      {view === 'domains' && <TlsDomains />}
      {view === 'certificates' && <CertInventory />}
      {view === 'identities' && <Suspense fallback={null}><IdentitiesView /></Suspense>}
    </ListPage>
  );
}
