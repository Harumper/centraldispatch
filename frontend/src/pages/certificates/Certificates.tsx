// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS (skeleton) — the TLS / SSL page, DOMAIN-FIRST: « By domain » (default) shows each domain's TLS story
 * at a glance and opens its read-only TLS view; « Certificates » is the inventory as it was (lifecycle actions,
 * filters, the failing banner). `?state=` (dashboard deep links) opens the inventory. C3: « Settings » holds the TLS
 * settings (the same views as Settings → Certificates), for whoever sees the settings.
 */
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { LockClosedIcon, Cog6ToothIcon, GlobeAltIcon, DocumentTextIcon } from '@heroicons/react/24/outline';
import { DataViewHeader, ListPage } from '../../components/DataView';
import { useAuthStore } from '../../stores/authStore';
import TlsDomains from './TlsDomains';
import CertInventory from './CertInventory';
import TlsSettings from './TlsSettings';

type View = 'domains' | 'certificates' | 'settings';
const VIEWS: Array<{ key: View; icon: typeof GlobeAltIcon }> = [{ key: 'domains', icon: GlobeAltIcon }, { key: 'certificates', icon: DocumentTextIcon }, { key: 'settings', icon: Cog6ToothIcon }];

export default function Certificates() {
  const { t } = useTranslation(['certificates', 'common']);
  const [params, setParams] = useSearchParams();
  // C3: the TLS settings for whoever sees Settings (not a client nor a scoped account — the same rule as the menu).
  const canSettings = useAuthStore((s) => s.user?.role !== 'CLIENT' && !s.user?.scoped);
  const views = VIEWS.filter((v) => v.key !== 'settings' || canSettings);
  const asked = params.get('view');
  const view: View = params.has('state') ? 'certificates' : views.some((v) => v.key === asked) ? asked as View : 'domains';
  const choose = (v: View) => setParams(v === 'domains' ? {} : { view: v }, { replace: true });

  return (
    <ListPage>
      <DataViewHeader title={t('title')} subtitle={t('subtitle')} icon={LockClosedIcon} />
      <div role="tablist" aria-label={t('house.views')} className="flex flex-wrap gap-2 mb-4" data-testid="tls-views">
        {views.map(({ key, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => choose(key)} data-testid={`tls-view-${key}`}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-colors ${view === key ? 'bg-primary-600 text-white' : 'bg-surface-tertiary text-content-secondary hover:text-content-primary'}`}>
            <Icon className="h-4 w-4" />{t(`house.view.${key}`)}
          </button>
        ))}
      </div>
      {view === 'domains' && <TlsDomains />}
      {view === 'certificates' && <CertInventory />}
      {view === 'settings' && <TlsSettings />}
    </ListPage>
  );
}
