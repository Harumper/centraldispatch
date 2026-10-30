// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — where the domain's public TLS ends: on the Master (default) or on its Dispatcher (the
 * Master then passes the TLS stream through by SNI and holds no key for it). Offered only for a
 * domain served by a Dispatcher behind a Master, without WAF. Saved by the TLS home's single form (TlsAxisA / useAxisAForm;
 * update-only fields, never part of the create payload). The switch is AUTOMATIC (the handover: the Dispatcher is recreated if needed and
 * gets its certificate, then the TLS moves; the Master keeps serving meanwhile) — said, no « recreate » to do by hand.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { traefikApi } from '../../services/api';
import type { Domain, TraefikInstance, TlsTermination, CertCustody } from '../../types';
import { useAuthStore } from '../../stores/authStore';

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const hint = 'text-xs mt-1 sm:col-start-2 sm:-mt-2';

export interface TerminationValue { termination: TlsTermination; custody: CertCustody }
/** CONTROLLED only (lot IA-0b: its standalone mode, with its own save, was used nowhere): the TLS home's single form owns the draft. */
interface Props { domain: Domain; value: TerminationValue; onChange: (v: TerminationValue) => void }

export default function TerminationSection({ domain, value, onChange }: Props) {
  const { t } = useTranslation(['domains']);
  const isAdmin = useAuthStore((s) => s.isAdmin()); // lot C3 (decision 1): termination and custody are admin decisions
  const { termination, custody } = value;
  const setTermination = (v: TlsTermination) => onChange({ termination: v, custody });
  const setCustody = (v: CertCustody) => onChange({ termination, custody: v });

  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const instance = instances?.find((i) => i.id === domain.traefikId);

  if (!instance || instance.role !== 'DISPATCHER' || !instance.parentId) return null;
  const dirty = termination !== (domain.tlsTermination ?? 'MASTER') || (termination === 'DISPATCHER' && custody !== (domain.dispatcherCustody ?? 'ISOLATED'));

  return (
    <section data-testid="termination-section">
      {instance.wafEnabled ? (
        <p className="text-sm text-content-secondary" data-testid="termination-waf">{t('domains:termination.wafBlocked')}</p>
      ) : (
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
          <div className="contents">
            <label className="text-sm text-content-secondary sm:pt-2.5" htmlFor="tls-termination">{t('domains:termination.label')}</label>
            <select id="tls-termination" value={termination} disabled={!isAdmin} aria-describedby={isAdmin ? undefined : 'termination-admin-locked'} onChange={(e) => setTermination(e.target.value as TlsTermination)} className={inputClass}>
              <option value="MASTER">{t('domains:termination.MASTER')}</option>
              <option value="DISPATCHER">{t('domains:termination.DISPATCHER', { name: instance.name })}</option>
            </select>
            {!isAdmin && <p id="termination-admin-locked" className={`${hint} text-warning`} data-testid="termination-admin-locked">{t('domains:termination.adminLocked')}</p>}
            <p className={`${hint} text-content-muted`}>{t(`domains:termination.${termination}Desc`)}</p>
          </div>
          {termination === 'DISPATCHER' && (
            <div className="contents">
              <label className="text-sm text-content-secondary sm:pt-2.5" htmlFor="dispatcher-custody">{t('domains:termination.custody')}</label>
              <select id="dispatcher-custody" value={custody} disabled={!isAdmin} aria-describedby={isAdmin ? undefined : 'termination-admin-locked'} onChange={(e) => setCustody(e.target.value as CertCustody)} className={inputClass}>
                <option value="ISOLATED">{t('domains:termination.ISOLATED')}</option>
                <option value="CENTRAL">{t('domains:termination.CENTRAL')}</option>
              </select>
              <p className={`${hint} text-content-muted`}>{t(`domains:termination.${custody}Desc`)}</p>
            </div>
          )}
          {dirty && <p className="text-xs text-content-secondary sm:col-span-2" data-testid="termination-handover-hint">{t(termination === 'DISPATCHER' ? 'domains:termination.handoverToDispatcher' : 'domains:termination.handoverToMaster', { name: instance.name })}</p>}
          {!isAdmin && <p className="text-xs text-content-secondary sm:col-span-2" data-testid="termination-admin-only">{t('domains:termination.adminOnly')}</p>}
        </div>
      )}
    </section>
  );
}
