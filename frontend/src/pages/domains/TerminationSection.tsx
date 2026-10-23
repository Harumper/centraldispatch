// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — where the domain's public TLS ends: on the Master (default) or on its Dispatcher (the
 * Master then passes the TLS stream through by SNI and holds no key for it). Offered only for a
 * domain served by a Dispatcher behind a Master, without WAF. Saved on its own (update-only fields:
 * never part of the create payload). The Dispatcher must be recreated to open its :443.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { domainApi, traefikApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { Domain, TraefikInstance, TlsTermination, CertCustody } from '../../types';
import { useAuthStore } from '../../stores/authStore';

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const sectionTitle = 'text-sm font-semibold text-neutral uppercase tracking-wider';

export interface TerminationValue { termination: TlsTermination; custody: CertCustody }
interface Props {
  domain: Domain;
  /** Inside another card — no own title nor separator. */
  embedded?: boolean;
  /** CONTROLLED (the TLS home's single save): the form owns the draft — no own save button, a label / control grid. */
  value?: TerminationValue;
  onChange?: (v: TerminationValue) => void;
}

export default function TerminationSection({ domain, embedded = false, value, onChange }: Props) {
  const { t } = useTranslation(['domains']);
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((s) => s.isAdmin()); // lot C3 (decision 1): termination and custody are admin decisions
  const [own, setOwn] = useState<TerminationValue>({ termination: domain.tlsTermination ?? 'MASTER', custody: domain.dispatcherCustody ?? 'ISOLATED' });
  useEffect(() => { setOwn({ termination: domain.tlsTermination ?? 'MASTER', custody: domain.dispatcherCustody ?? 'ISOLATED' }); }, [domain.tlsTermination, domain.dispatcherCustody]);
  const controlled = !!onChange;
  const { termination, custody } = controlled && value ? value : own;
  const setTermination = (v: TlsTermination) => (controlled ? onChange!({ termination: v, custody }) : setOwn({ termination: v, custody }));
  const setCustody = (v: CertCustody) => (controlled ? onChange!({ termination, custody: v }) : setOwn({ termination, custody: v }));

  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const instance = instances?.find((i) => i.id === domain.traefikId);

  const save = useMutation({
    // Track 1 lot 2: the custody only goes with a Dispatcher termination (the server stores none on the Master).
    mutationFn: () => domainApi.updateDomain(domain.id, termination === 'DISPATCHER' ? { tlsTermination: termination, dispatcherCustody: custody } : { tlsTermination: termination }),
    onSuccess: (res: { data: { terminationWarning?: string } }) => {
      toast.success(t('domains:termination.saved'));
      if (res.data.terminationWarning) toast(res.data.terminationWarning, { icon: '⚠️', duration: 10_000 });
      queryClient.invalidateQueries({ queryKey: ['domain', domain.id] });
      queryClient.invalidateQueries({ queryKey: ['domains'] }); // the TLS home and the lists read the list
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:termination.saveFailed'))),
  });

  if (!instance || instance.role !== 'DISPATCHER' || !instance.parentId) return null;
  const dirty = termination !== (domain.tlsTermination ?? 'MASTER') || (termination === 'DISPATCHER' && custody !== (domain.dispatcherCustody ?? 'ISOLATED'));

  return (
    <section className={embedded ? '' : 'border-b border-border pb-6'} data-testid="termination-section">
      {!embedded && <h4 className={sectionTitle}>{t('domains:termination.title')}</h4>}
      {instance.wafEnabled ? (
        <p className={`${embedded ? '' : 'mt-3 '}text-sm text-content-secondary`} data-testid="termination-waf">{t('domains:termination.wafBlocked')}</p>
      ) : (
        <div className={controlled ? 'grid gap-x-4 gap-y-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start' : `${embedded ? '' : 'mt-4 '}space-y-4`}>
          <div className={controlled ? 'contents' : ''}>
            <label className={controlled ? 'text-sm text-content-secondary sm:pt-2.5' : 'block text-sm text-content-secondary mb-1'} htmlFor="tls-termination">{t('domains:termination.label')}</label>
            <select id="tls-termination" value={termination} disabled={!isAdmin} aria-describedby={isAdmin ? undefined : 'termination-admin-locked'} onChange={(e) => setTermination(e.target.value as TlsTermination)} className={inputClass}>
              <option value="MASTER">{t('domains:termination.MASTER')}</option>
              <option value="DISPATCHER">{t('domains:termination.DISPATCHER', { name: instance.name })}</option>
            </select>
            {!isAdmin && <p id="termination-admin-locked" className={`text-xs text-warning mt-1 ${controlled ? 'sm:col-start-2 sm:-mt-2' : ''}`} data-testid="termination-admin-locked">{t('domains:termination.adminLocked')}</p>}
            <p className={`text-xs text-content-muted mt-1 ${controlled ? 'sm:col-start-2 sm:-mt-2' : ''}`}>{t(`domains:termination.${termination}Desc`)}</p>
          </div>
          {termination === 'DISPATCHER' && (
            <div className={controlled ? 'contents' : ''}>
              <label className={controlled ? 'text-sm text-content-secondary sm:pt-2.5' : 'block text-sm text-content-secondary mb-1'} htmlFor="dispatcher-custody">{t('domains:termination.custody')}</label>
              <select id="dispatcher-custody" value={custody} disabled={!isAdmin} aria-describedby={isAdmin ? undefined : 'termination-admin-locked'} onChange={(e) => setCustody(e.target.value as CertCustody)} className={inputClass}>
                <option value="ISOLATED">{t('domains:termination.ISOLATED')}</option>
                <option value="CENTRAL">{t('domains:termination.CENTRAL')}</option>
              </select>
              <p className={`text-xs text-content-muted mt-1 ${controlled ? 'sm:col-start-2 sm:-mt-2' : ''}`}>{t(`domains:termination.${custody}Desc`)}</p>
            </div>
          )}
          {dirty && <p className={`text-xs text-warning ${controlled ? 'sm:col-span-2' : ''}`} data-testid="termination-recreate">{t('domains:termination.recreateHint', { name: instance.name })}{' '}
            <Link to={`/containers/${instance.id}`} className="text-link hover:text-link-hover underline" data-testid="termination-recreate-link">{t('domains:termination.openDispatcher', { name: instance.name })}</Link></p>}
          {!isAdmin && <p className={`text-xs text-content-secondary ${controlled ? 'sm:col-span-2' : ''}`} data-testid="termination-admin-only">{t('domains:termination.adminOnly')}</p>}
          {isAdmin && !controlled && <div className="flex justify-end">
            <button type="button" onClick={() => save.mutate()} disabled={!dirty || save.isPending}
              className="px-4 py-2 bg-primary-700 rounded-lg hover:bg-primary-800 text-white transition-colors disabled:opacity-50">
              {t('domains:termination.save')}
            </button>
          </div>}
        </div>
      )}
    </section>
  );
}
