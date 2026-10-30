// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS: the « Certificates » view of the TLS / SSL page (unchanged inventory, moved out of the page shell).
 * Lot UI-1 — the certificate inventory: one row per certificate CentralDispatch knows (its own and its
 * consumers'), filterable and sortable; who holds the key and where TLS ends readable without a click.
 * A row opens the certificate's detail. Lot UI-2a: renew a row; renewals failing in a banner; `?state=FAILING` opens on
 * them. Lot IA-0b: the owner filter also offers the Dispatchers and the standby hosts — narrowed on the client over the
 * server's « machine identities » filter (the inventory route's filter is unchanged).
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { certManagerApi, type InventoryFilters, type CertState, type OwnerKind } from '../../services/certManagerApi';
import { ExpiryBadge, CertStateCell, CranBadge, KeyLocation } from './certBadges';
import { useCertRedundancy } from './useCertRedundancy';
import { ownerLabel } from './ownerLabel';
import { useIdentitiesTab } from './useIdentitiesTab';
import { IDENTITIES_PATH } from '../../lib/clientNav';
import FailingBanner from './FailingBanner';
import { certCounters } from '../../lib/certCounters';
import RenewButton from './RenewButton';

const STATES: CertState[] = ['EXPIRED', 'FAILING', 'RENEWING', 'EXPIRING', 'VALID'];
/** Lot IA-0b: the owners the server filters (CD / every machine identity / backend agents) and the two narrowed here. */
const OWNERS = ['CD', 'CONSUMER', 'AGENT', 'DISPATCHER', 'STANDBY'] as const;
type OwnerChoice = (typeof OWNERS)[number];
const LOCAL_OWNERS: ReadonlySet<OwnerKind> = new Set(['DISPATCHER', 'STANDBY']);
// Lot 3: condensed filters — two per row on a narrow screen, one line when there is room (never a page scroll).
const select = 'w-full sm:w-auto min-w-0 px-2.5 py-1.5 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

export default function CertInventory() {
  const { t } = useTranslation(['certificates', 'common']);
  const [params] = useSearchParams();
  const fromUrl = params.get('state')?.split(',').filter((x): x is CertState => (STATES as string[]).includes(x));
  const [filters, setFilters] = useState<InventoryFilters>({ sort: 'expiry', ...(fromUrl?.length ? { state: fromUrl } : {}) });
  const { data: status } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, refetchInterval: 15_000 });
  const set = <K extends keyof InventoryFilters>(k: K, v: InventoryFilters[K] | '') => setFilters((f) => ({ ...f, [k]: v === '' ? undefined : v }));
  const [ownerKind, setOwnerKind] = useState<OwnerKind | null>(null); // DISPATCHER / STANDBY: narrowed on the client
  const setOwner = (v: OwnerChoice | '') => {
    const local = v !== '' && LOCAL_OWNERS.has(v);
    setOwnerKind(local ? v : null);
    set('owner', local ? 'CONSUMER' : (v as InventoryFilters['owner'] | ''));
  };
  const { data: served, isLoading, isError } = useQuery({ queryKey: ['cert-inventory', filters], queryFn: () => certManagerApi.inventory(filters), refetchInterval: 30_000 });
  const certs = useMemo(() => (ownerKind ? served?.filter((c) => c.owner.kind === ownerKind) : served), [served, ownerKind]);
  const navigate = useNavigate();
  // The whole row opens the detail (the site's list pattern) — but never over a link or an action of its own,
  // nor when the user was selecting text. The name stays the keyboard target (a real link).
  const identities = useIdentitiesTab(); // lots NAV-3 / 3-bis: every machine identity owner links to the TLS page's tab
  const openRow = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest('a, button, input, select, textarea, label')) return;
    if (window.getSelection?.()?.toString()) return;
    navigate(`/certificates/${id}`);
  };
  // Search on the names: client-side, over what the server filters returned (no API change).
  const [search, setSearch] = useState('');
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? certs?.filter((c) => c.names.some((n) => n.toLowerCase().includes(q))) : certs;
  }, [certs, search]);

  // Lot 3: the status line — counted on the client (no API call added).
  // A redundant covered row is not counted as failing (lib/certRedundancy) — same truth as its badge.
  const redundancy = useCertRedundancy();
  const failingCount = (status?.state?.summary?.failing ?? []).filter((f) => !redundancy.nameKeys.has(f.names)).length;
  const counters = certCounters(certs, failingCount, filters);

  // The page shell (ListPage + header + views) is Certificates.tsx; this is the « Certificates » view.
  return (
    <>
      <div className="space-y-4 min-w-0">
      {/* Lot 3: information, not actions — the counts; renewals are per certificate (on its row, in its detail) */}
      <p className="flex flex-wrap items-center gap-y-1 text-sm text-content-secondary whitespace-pre-wrap" data-testid="cert-counters">
        <span>{t('counters.listed', { count: counters.listed })}</span><span aria-hidden="true">{' · '}</span>
        <span className={counters.toRenew ? 'text-warning' : undefined}>{t('counters.toRenew', { count: counters.toRenew })}</span><span aria-hidden="true">{' · '}</span>
        <span className={counters.failing ? 'text-danger' : undefined}>{t('counters.failing', { count: counters.failing })}</span>
        {counters.filtered && <span className="text-xs text-content-muted">{' '}({t('counters.filtered')})</span>}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center" role="group" aria-label={t('filters.label')}>
        <div className="relative w-full sm:flex-1 sm:min-w-[12rem] sm:max-w-md">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted pointer-events-none" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('search')} aria-label={t('search')} data-testid="cert-search"
            className="w-full pl-10 pr-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary placeholder-content-muted focus:outline-none focus:ring-2 focus:ring-primary-500/50 text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <select aria-label={t('filters.state')} className={select} value={filters.state?.[0] ?? ''} onChange={(e) => set('state', e.target.value ? [e.target.value as CertState] : '')}>
          <option value="">{t('filters.anyState')}</option>
          {STATES.map((s) => <option key={s} value={s}>{t(`state.${s}`)}</option>)}
        </select>
        <select aria-label={t('filters.expiring')} className={select} value={filters.expiringWithinDays ?? ''} onChange={(e) => set('expiringWithinDays', e.target.value ? Number(e.target.value) : '')}>
          <option value="">{t('filters.anyExpiry')}</option>
          {[7, 30].map((d) => <option key={d} value={d}>{t('filters.within', { count: d })}</option>)}
        </select>
        <select aria-label={t('filters.cran')} className={select} value={filters.cran ?? ''} onChange={(e) => set('cran', e.target.value as InventoryFilters['cran'] | '')}>
          <option value="">{t('filters.anyCran')}</option>
          {(['MASTER', 'DISPATCHER', 'BACKEND', 'HANDOVER'] as const).map((c) => <option key={c} value={c}>{c === 'HANDOVER' ? t('filters.handover') : t(`cran.${c}`)}</option>)}
        </select>
        <select aria-label={t('filters.owner')} className={select} value={ownerKind ?? filters.owner ?? ''} onChange={(e) => setOwner(e.target.value as OwnerChoice | '')}>
          <option value="">{t('filters.anyOwner')}</option>
          {OWNERS.map((o) => <option key={o} value={o}>{t(`filters.owner${o}`)}</option>)}
        </select>
        <select aria-label={t('filters.sort')} className={select} value={filters.sort ?? 'expiry'} onChange={(e) => set('sort', e.target.value as InventoryFilters['sort'])}>
          {(['expiry', 'state', 'name'] as const).map((s) => <option key={s} value={s}>{t(`filters.sort_${s}`)}</option>)}
        </select>
        </div>
      </div>
      {/* the « renewal failing » banner, kept as it was, just above the table */}
      <FailingBanner status={status} exclude={redundancy.nameKeys} onShow={() => set('state', ['FAILING'])} />

      {isLoading && <p className="text-content-muted text-sm">{t('common:loading')}</p>}
      {isError && <p className="text-danger text-sm">{t('loadFailed')}</p>}
      {certs && certs.length === 0 && <p className="text-content-muted text-sm" data-testid="cert-inventory-empty">{t('empty')}</p>}
      {certs && certs.length > 0 && shown?.length === 0 && <p className="text-content-muted text-sm" data-testid="cert-search-empty">{t('searchEmpty')}</p>}
      {shown && shown.length > 0 && (
        // Bounded inside the page: a wide table scrolls here, never the window.
        <div className="max-w-full overflow-x-auto bg-surface-secondary rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-content-muted border-b border-border">
                {['names', 'expires', 'state', 'key', 'cran', 'owner', 'mode'].map((c) => <th key={c} className="py-3 px-4 font-medium whitespace-nowrap">{t(`col.${c}`)}</th>)}
                <th className="py-3 px-4"><span className="sr-only">{t('actions.label')}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} onClick={(e) => openRow(e, c.id)} data-testid="cert-inventory-row"
                  className="border-b border-border/50 last:border-b-0 align-top cursor-pointer hover:bg-surface-tertiary/50 transition-colors focus-within:bg-surface-tertiary/50 focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary-500">
                  <td className="py-3 px-4 min-w-[12rem] max-w-[28rem] [overflow-wrap:anywhere]"><Link to={`/certificates/${c.id}`} className="text-link hover:text-link-hover focus:outline-none">{c.names.join(', ')}</Link></td>
                  <td className="py-3 px-4 whitespace-nowrap"><ExpiryBadge cert={c} /></td>
                  <td className="py-3 px-4"><CertStateCell cert={c} redundant={redundancy.byId.get(c.id)} /></td>
                  <td className="py-3 px-4"><KeyLocation cert={c} /></td>
                  <td className="py-3 px-4"><CranBadge cert={c} /></td>
                  <td className="py-3 px-4 text-content-secondary">{identities && c.owner.kind !== 'CD' /* every machine identity: agent, Dispatcher, standby host, DNS-01 client */
                    ? <Link to={IDENTITIES_PATH} className="text-link hover:text-link-hover" data-testid="cert-owner-link">{ownerLabel(c, t)}</Link> /* NAV-3: its home */
                    : ownerLabel(c, t)}</td>
                  <td className="py-3 px-4"><span className="text-xs px-2 py-1 rounded badge-info">{c.challenge === 'DNS01' ? 'DNS-01' : 'HTTP-01'}</span></td>
                  {/* The row's own action: its click never opens the detail */}
                  <td className="py-3 px-4 text-right cursor-default" onClick={(e) => e.stopPropagation()}><RenewButton cert={c} status={status} compact /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </>
  );
}
