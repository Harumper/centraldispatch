// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5, IA-2a — Q1 of the Termination block: WHERE the domain's PUBLIC TLS is decrypted, as cards — Master · Dispatcher
 * (the Master then passes the stream through by SNI and holds no key) · Backend (passthrough, to come). CONTROLLED: the
 * TLS home's ONE draft (useAxisAForm) owns the value and saves it (PUT /domains/:id, update-only fields).
 * Each unavailable choice is greyed WITH its reason, computed on the CLIENT from what the page already reads — never by
 * asking the server's termination guard (the server stays the judge at save time):
 *  - Dispatcher: not behind a Master; no certificate in the DRAFT; a WAF on that Dispatcher — the WAF domains NAMED (B1);
 *  - CENTRAL custody: not with an HTTP-01 draft (A3); ISOLATED: says when the DNS-01 broker is off (client delegation, A5).
 * The full HTTP-01 eligibility (global settings + every neighbour of the Master tree) is NOT predicted here.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { domainApi, traefikApi } from '../../services/api';
import { useFeatures } from '../../hooks/useFeatures';
import type { Domain, TraefikInstance, TlsTermination, CertCustody } from '../../types';
import { useAuthStore } from '../../stores/authStore';

export interface TerminationValue { termination: TlsTermination; custody: CertCustody }
/** `draft`: the certificate fields of the SAME draft (A3, A4: judged on what is being edited, not on what is saved). */
interface Props { domain: Domain; value: TerminationValue; onChange: (v: TerminationValue) => void; draft: { certificateType: string; certMode: string } }

const card = (on: boolean, disabled: boolean) => `flex gap-3 rounded-lg border p-3 ${on ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary bg-surface-tertiary/40'} ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-primary-500/60'}`;

function Card({ name, value, on, disabled, title, desc, reason, onPick, testId }: { name: string; value: string; on: boolean; disabled: boolean; title: string; desc: string; reason?: ReactNode; onPick: () => void; testId: string }) {
  return (
    <label className={card(on, disabled)} data-testid={testId} data-disabled={disabled || undefined}>
      <input type="radio" name={name} value={value} checked={on} disabled={disabled} onChange={onPick} className="mt-1 text-primary-500 focus:ring-primary-500" aria-label={title} />
      <span className="space-y-1 min-w-0">
        <span className="block text-sm font-medium text-content-primary">{title}</span>
        <span className="block text-xs text-content-muted">{desc}</span>
        {reason && <span className="block text-xs text-warning" data-testid={`${testId}-reason`}>{reason}</span>}
      </span>
    </label>
  );
}

export default function TerminationSection({ domain, value, onChange, draft }: Props) {
  const { t } = useTranslation(['domains']);
  const isAdmin = useAuthStore((s) => s.isAdmin()); // lot C3 (decision 1): termination and custody are admin decisions
  const { delegation } = useFeatures();
  const { termination, custody } = value;
  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const { data: domains } = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data) });
  const instance = instances?.find((i) => i.id === domain.traefikId);
  const internal = instance?.role === 'DISPATCHER' && !!instance.parentId;
  const wafNames = (domains ?? []).filter((x) => x.traefikId === domain.traefikId && x.wafEnabled).map((x) => x.name);
  const wafOn = !!instance?.wafEnabled || wafNames.length > 0;
  const loading = instances === undefined; // never a wrong reason while the instances load: just not offered yet
  const whyNoDispatcher: ReactNode = loading ? null : !internal ? t('domains:termination.why.noDispatcher')
    : draft.certificateType === 'NONE' ? t('domains:termination.why.noCert')
    : wafOn ? <>{wafNames.length ? t('domains:termination.why.waf', { domains: wafNames.join(', ') }) : t('domains:termination.wafBlocked')}{' '}
      <Link to={`/waf/${domain.traefikId}?tab=domains`} className="text-link hover:text-link-hover underline" data-testid="termination-waf-link">{t('domains:termination.why.wafLink')}</Link></> : null;
  const centralRefused = draft.certMode === 'HTTP_PER_HOST';
  const dirty = termination !== (domain.tlsTermination ?? 'MASTER') || (termination === 'DISPATCHER' && custody !== (domain.dispatcherCustody ?? 'ISOLATED'));
  const pick = (v: Partial<TerminationValue>) => onChange({ termination, custody, ...v });
  const name = instance?.name ?? '';

  return (
    <section className="space-y-3" data-testid="termination-section">
      <div role="radiogroup" aria-label={t('domains:termination.label')} aria-describedby={isAdmin ? undefined : 'termination-admin-locked'} className="grid gap-2 sm:grid-cols-3" data-testid="termination-q1">
        <Card name="tls-termination" value="MASTER" on={termination === 'MASTER'} disabled={!isAdmin} title={t('domains:termination.MASTER')} desc={t('domains:termination.MASTERDesc')} onPick={() => pick({ termination: 'MASTER' })} testId="termination-card-master" />
        <Card name="tls-termination" value="DISPATCHER" on={termination === 'DISPATCHER'} disabled={!isAdmin || loading || !!whyNoDispatcher}
          title={internal ? t('domains:termination.DISPATCHER', { name }) : t('domains:termination.DISPATCHER_ANY')} desc={t('domains:termination.DISPATCHERDesc')}
          reason={whyNoDispatcher ?? undefined} onPick={() => pick({ termination: 'DISPATCHER' })} testId="termination-card-dispatcher" />
        <Card name="tls-termination" value="BACKEND" on={false} disabled title={t('domains:termination.BACKEND')} desc={t('domains:termination.BACKENDDesc')}
          reason={t('domains:termination.why.passthrough')} onPick={() => {}} testId="termination-card-backend" />
      </div>
      {/* lot C: the reason right beside the disabled choices, not only at the bottom */}
      {!isAdmin && <p id="termination-admin-locked" className="text-xs text-warning" data-testid="termination-admin-locked">{t('domains:termination.adminLocked')}</p>}
      {termination === 'DISPATCHER' && (
        <div role="radiogroup" aria-label={t('domains:termination.custody')} className="grid gap-2 sm:grid-cols-2" data-testid="termination-custody">
          <Card name="dispatcher-custody" value="ISOLATED" on={custody === 'ISOLATED'} disabled={!isAdmin} title={t('domains:termination.ISOLATED')} desc={t('domains:termination.ISOLATEDDesc')}
            reason={delegation ? undefined : t('domains:termination.why.brokerOff')} onPick={() => pick({ custody: 'ISOLATED' })} testId="termination-card-isolated" />
          <Card name="dispatcher-custody" value="CENTRAL" on={custody === 'CENTRAL'} disabled={!isAdmin || centralRefused} title={t('domains:termination.CENTRAL')} desc={t('domains:termination.CENTRALDesc')}
            reason={centralRefused ? t('domains:termination.why.centralHttp01') : undefined} onPick={() => pick({ custody: 'CENTRAL' })} testId="termination-card-central" />
        </div>
      )}
      {dirty && internal && <p className="text-xs text-content-secondary" data-testid="termination-handover-hint">{t(termination === 'DISPATCHER' ? 'domains:termination.handoverToDispatcher' : 'domains:termination.handoverToMaster', { name })}</p>}
      {!isAdmin && <p className="text-xs text-content-secondary" data-testid="termination-admin-only">{t('domains:termination.adminOnly')}</p>}
    </section>
  );
}
