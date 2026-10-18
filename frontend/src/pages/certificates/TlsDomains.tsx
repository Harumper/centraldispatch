// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, level 1 — every domain with its TLS story at a glance: the served certificate (+ expiry), where the
 * public TLS ends (axis A), its WAF, its weakest backend posture (axis B). Filterable; a row opens the domain's
 * TLS view (level 2). Read only — each part keeps its own management page.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useTlsHouse } from './useTlsHouse';
import { CertPill, TerminationPill, WafPill, BackendPill } from './tlsLook';
import { POSTURE_ORDER } from '../../lib/servicePosture';
import { usePostureLabel } from '../services/postureLook';

const select = 'w-full sm:w-auto min-w-0 px-2.5 py-1.5 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';
const TONES = ['bad', 'warn', 'unknown', 'ok', 'none'] as const;

export default function TlsDomains() {
  const { t } = useTranslation(['certificates', 'canvas', 'common', 'waf', 'services']);
  const navigate = useNavigate();
  const postureLabel = usePostureLabel();
  const { views, isLoading, isError } = useTlsHouse();
  const [f, setF] = useState({ search: '', tone: '', termination: '', waf: '', backend: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const shown = useMemo(() => views.filter((v) => {
    if (f.search && !v.domain.name.toLowerCase().includes(f.search.trim().toLowerCase())) return false;
    if (f.tone && v.cert.tone !== f.tone) return false;
    if (f.termination && v.termination.active !== f.termination) return false;
    if (f.waf && String(v.waf.on) !== f.waf) return false;
    if (f.backend && (v.backend.head ?? 'noRoute') !== f.backend) return false;
    return true;
  }), [views, f]);
  const open = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest('a, button')) return;
    navigate(`/certificates/domain/${id}`);
  };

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
            {(['MASTER', 'DISPATCHER'] as const).map((x) => <option key={x} value={x}>{t(`house.termination.${x}`)}</option>)}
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
      {shown.length > 0 && (
        <div className="max-w-full overflow-x-auto bg-surface-secondary rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-content-muted border-b border-border">
                {(['domain', 'cert', 'termination', 'waf', 'backend'] as const).map((c) => <th key={c} className="py-3 px-4 font-medium whitespace-nowrap">{t(`house.col.${c}`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((v) => (
                <tr key={v.domain.id} onClick={(e) => open(e, v.domain.id)} data-testid="tls-domain-row"
                  className="border-b border-border/50 last:border-b-0 cursor-pointer hover:bg-surface-tertiary/50 transition-colors">
                  <td className="py-3 px-4 min-w-[12rem] [overflow-wrap:anywhere]"><Link to={`/certificates/domain/${v.domain.id}`} className="text-link hover:text-link-hover">{v.domain.name}</Link></td>
                  <td className="py-3 px-4 whitespace-nowrap"><CertPill v={v} /></td>
                  <td className="py-3 px-4 whitespace-nowrap"><TerminationPill v={v} /></td>
                  <td className="py-3 px-4 whitespace-nowrap"><WafPill v={v} /></td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <BackendPill v={v} />
                    {v.backend.services.some((s) => s.reco) && <span className="ml-1 text-xs text-content-muted">{t('house.recos', { count: v.backend.services.filter((s) => s.reco).length })}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
