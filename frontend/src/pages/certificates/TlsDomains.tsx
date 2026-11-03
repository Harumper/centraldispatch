// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, level 1 — every domain with its TLS story at a glance: the served certificate (+ expiry), where the
 * public TLS ends (axis A), its WAF, its weakest backend posture (axis B). Filterable (search + 4 filters); a card —
 * the shared list row of Domains — opens the domain's TLS view (level 2). Read only — each part keeps its own page.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useTlsHouse } from './useTlsHouse';
import TlsDomainCard from './TlsDomainCard';
import { POSTURE_ORDER } from '../../lib/servicePosture';
import { usePostureLabel } from '../services/postureLook';

const select = 'w-full sm:w-auto min-w-0 px-2.5 py-1.5 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';
const TONES = ['bad', 'warn', 'unknown', 'ok', 'none'] as const;

export default function TlsDomains() {
  const { t } = useTranslation(['certificates', 'canvas', 'common', 'waf', 'services']);
  const postureLabel = usePostureLabel();
  const { views, isLoading, isError } = useTlsHouse();
  const [f, setF] = useState({ search: '', tone: '', termination: '', waf: '', backend: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const shown = useMemo(() => views.filter((v) => {
    if (f.search && !v.domain.name.toLowerCase().includes(f.search.trim().toLowerCase())) return false;
    if (f.tone && v.cert.tone !== f.tone) return false;
    if (f.termination && (v.termination.backend ? 'BACKEND' : v.termination.active) !== f.termination) return false;
    if (f.waf && String(v.waf.on) !== f.waf) return false;
    if (f.backend && (v.backend.head ?? 'noRoute') !== f.backend) return false;
    return true;
  }), [views, f]);

  return (
    <div className="space-y-4 min-w-0" data-testid="tls-domains">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center" role="group" aria-label={t('filters.label')}>
        <div className="relative w-full sm:flex-1 sm:min-w-[12rem] sm:max-w-md">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted pointer-events-none" />
          <input type="search" value={f.search} onChange={set('search')} placeholder={t('house.search')} aria-label={t('house.search')} data-testid="tls-search"
            className="w-full pl-10 pr-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary placeholder-content-muted focus:outline-none focus:ring-2 focus:ring-primary-500/50 text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <select aria-label={t('house.col.cert')} className={select} value={f.tone} onChange={set('tone')} data-testid="tls-filter-cert">
            <option value="">{t('house.anyCert')}</option>
            {TONES.map((x) => <option key={x} value={x}>{t(`canvas:certLock.${x}`)}</option>)}
          </select>
          <select aria-label={t('house.col.termination')} className={select} value={f.termination} onChange={set('termination')} data-testid="tls-filter-termination">
            <option value="">{t('house.anyTermination')}</option>
            {(['MASTER', 'DISPATCHER', 'BACKEND'] as const).map((x) => <option key={x} value={x}>{t(`house.termination.${x}`)}</option>)}
          </select>
          <select aria-label={t('house.col.waf')} className={select} value={f.waf} onChange={set('waf')} data-testid="tls-filter-waf">
            <option value="">{t('house.anyWaf')}</option>
            <option value="true">{t('house.wafOn')}</option><option value="false">{t('waf:domains.off')}</option>
          </select>
          <select aria-label={t('house.col.backend')} className={select} value={f.backend} onChange={set('backend')} data-testid="tls-filter-backend">
            <option value="">{t('house.anyBackend')}</option>
            {[...POSTURE_ORDER, 'noRoute' as const].map((h) => <option key={h} value={h}>{postureLabel(h)}</option>)}
          </select>
        </div>
      </div>
      {isLoading && <p className="text-content-muted text-sm">{t('common:loading')}</p>}
      {isError && <p className="text-danger text-sm">{t('loadFailed')}</p>}
      {!isLoading && !isError && views.length === 0 && <p className="text-content-muted text-sm" data-testid="tls-domains-empty">{t('house.noDomains')}</p>}
      {!isLoading && views.length > 0 && shown.length === 0 && <p className="text-content-muted text-sm">{t('searchEmpty')}</p>}
      {/* One card per domain — the shared list row of Domains (TlsDomainCard → DataViewListItem); the table is gone */}
      {shown.length > 0 && <div className="space-y-3" data-testid="tls-domain-cards">{shown.map((v) => <TlsDomainCard key={v.domain.id} v={v} />)}</div>}
    </div>
  );
}
