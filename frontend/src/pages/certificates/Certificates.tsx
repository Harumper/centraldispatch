// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS (skeleton) — the TLS / SSL page, DOMAIN-FIRST: « By domain » (default) shows each domain's TLS story
 * at a glance and opens its read-only TLS view; « Certificates » is the inventory as it was (lifecycle actions,
 * filters, the failing banner). `?state=` (dashboard deep links) opens the inventory. Nothing is managed here that
 * was not already: every block links to its current surface.
 */
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { LockClosedIcon, Cog6ToothIcon, GlobeAltIcon, DocumentTextIcon } from '@heroicons/react/24/outline';
import { DataViewHeader, ListPage } from '../../components/DataView';
import TlsDomains from './TlsDomains';
import CertInventory from './CertInventory';

type View = 'domains' | 'certificates';
const VIEWS: Array<{ key: View; icon: typeof GlobeAltIcon }> = [{ key: 'domains', icon: GlobeAltIcon }, { key: 'certificates', icon: DocumentTextIcon }];

export default function Certificates() {
  const { t } = useTranslation(['certificates', 'common']);
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'certificates' || params.has('state') ? 'certificates' : 'domains';
  const choose = (v: View) => setParams(v === 'domains' ? {} : { view: v }, { replace: true });

  return (
    <ListPage>
      <DataViewHeader title={t('title')} subtitle={t('subtitle')} icon={LockClosedIcon}
        extra={/* Settings refonte lot 3: the certificates' configuration lives in Settings → Certificates */
          <Link to="/settings/certificates" data-testid="cert-configure-link"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg bg-surface-tertiary text-content-primary hover:bg-surface-tertiary/70 border border-border-secondary">
            <Cog6ToothIcon className="h-4 w-4" />{t('configure')}
          </Link>} />
      <div role="tablist" aria-label={t('house.views')} className="flex flex-wrap gap-2 mb-4" data-testid="tls-views">
        {VIEWS.map(({ key, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => choose(key)} data-testid={`tls-view-${key}`}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-colors ${view === key ? 'bg-primary-600 text-white' : 'bg-surface-tertiary text-content-secondary hover:text-content-primary'}`}>
            <Icon className="h-4 w-4" />{t(`house.view.${key}`)}
          </button>
        ))}
      </div>
      {view === 'domains' ? <TlsDomains /> : <CertInventory />}
    </ListPage>
  );
}
