// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5, IA-2a — Q1 of the Termination block: WHERE the domain's PUBLIC TLS is decrypted, as cards — Master · Dispatcher
 * (the Master then passes the stream through by SNI and holds no key) — the EDGE where CD ends it. Lot passthrough P4: no
 * « Backend » card here any more — the backend ending a host's TLS is a per-HOST flag ADDED to Master or Dispatcher, set in
 * its own section of the Termination block (Pro, admin), never a value of this choice. CONTROLLED: the
 * TLS home's ONE draft (useAxisAForm) owns the value and saves it (PUT /domains/:id, update-only fields).
 * Each unavailable choice is greyed WITH its reason, computed on the CLIENT from what the page already reads — never by
 * asking the server's termination guard (the server stays the judge at save time):
 *  - Dispatcher: not behind a Master; no certificate in the DRAFT; a WAF on that Dispatcher — the WAF domains NAMED (B1);
 * Lot R4: the Dispatcher's custody is no longer chosen — the server DEDUCES it from the certificate mode (lot R5,
 * custodyByMode): DNS_WILDCARD → CENTRAL (CentralDispatch issues), HTTP_PER_HOST → ISOLATED (the Dispatcher's own HTTP-01);
 * it is SAID here, from the draft's mode.
 * The full HTTP-01 eligibility (global settings + every neighbour of the Master tree) is NOT predicted here.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { domainApi, traefikApi } from '../../services/api';
import type { Domain, TraefikInstance, TlsTermination } from '../../types';
import { useAuthStore } from '../../stores/authStore';

/** `backend`: the « Backend » target (passthrough on every HTTP host) — added to the edge, never a value of the termination. */
export interface TerminationValue { termination: TlsTermination; backend: boolean }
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
  const { termination, backend } = value;
  const { data: pt } = useQuery({ queryKey: ['domain-passthrough', domain.id], queryFn: () => domainApi.getPassthrough(domain.id), enabled: isAdmin, retry: false });
  const blocked = (pt?.hosts ?? []).filter((h) => h.blockers.length);
  const whyNoBackend: ReactNode = !pt ? null : !pt.hosts.length ? t('domains:termination.backendWhy.noHost')
    : blocked.length && !backend ? t('domains:termination.backendWhy.hosts', { list: blocked.slice(0, 3).map((h) => `${h.host} (${h.blockers.map((b) => t(`domains:termination.backendBlocker.${b}`)).join(' ; ')})`).join(', ') + (blocked.length > 3 ? ` +${blocked.length - 3}` : '') }) : null;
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
  const deduced = draft.certMode === 'HTTP_PER_HOST' ? 'ISOLATED' : 'CENTRAL'; // lot R5: custodyByMode, server side
  const dirty = termination !== (domain.tlsTermination ?? 'MASTER');
  const pick = (v: Partial<TerminationValue>) => onChange({ termination, backend: false, ...v });
  const name = instance?.name ?? '';

  return (
    <section className="space-y-3" data-testid="termination-section">
      <div role="radiogroup" aria-label={t('domains:termination.label')} aria-describedby={isAdmin ? undefined : 'termination-admin-locked'} className="grid gap-2 sm:grid-cols-3" data-testid="termination-q1">
        <Card name="tls-termination" value="MASTER" on={!backend && termination === 'MASTER'} disabled={!isAdmin} title={t('domains:termination.MASTER')} desc={t('domains:termination.MASTERDesc')} onPick={() => pick({ termination: 'MASTER' })} testId="termination-card-master" />
        <Card name="tls-termination" value="DISPATCHER" on={!backend && termination === 'DISPATCHER'} disabled={!isAdmin || loading || !!whyNoDispatcher}
          title={internal ? t('domains:termination.DISPATCHER', { name }) : t('domains:termination.DISPATCHER_ANY')} desc={t('domains:termination.DISPATCHERDesc')}
          reason={whyNoDispatcher ?? undefined} onPick={() => pick({ termination: 'DISPATCHER' })} testId="termination-card-dispatcher" />
        <Card name="tls-termination" value="BACKEND" on={backend} disabled={!isAdmin || !pt || (!backend && !!whyNoBackend)} title={t('domains:termination.BACKEND')} desc={t('domains:termination.BACKENDDesc')}
          reason={whyNoBackend ?? undefined} onPick={() => pick({ backend: true })} testId="termination-card-backend" />
      </div>
      {backend && <p className="text-xs text-content-secondary" data-testid="termination-backend-note">{t('domains:termination.backendNote', { edge: termination === 'DISPATCHER' ? t('domains:termination.edgeDispatcher', { name }) : t('domains:termination.edgeMaster') })}</p>}
      {pt?.partial && <p className="text-xs text-warning" data-testid="termination-backend-partial">{t('domains:termination.backendPartial')}</p>}
      {/* lot C: the reason right beside the disabled choices, not only at the bottom */}
      {!isAdmin && <p id="termination-admin-locked" className="text-xs text-warning" data-testid="termination-admin-locked">{t('domains:termination.adminLocked')}</p>}
      {termination === 'DISPATCHER' && !backend && (
        <p className="text-xs text-content-secondary" data-testid="termination-custody-deduced" data-custody={deduced}>{t(`domains:termination.custodyDeduced.${deduced}`)}</p>
      )}
      {dirty && internal && <p className="text-xs text-content-secondary" data-testid="termination-handover-hint">{t(termination === 'DISPATCHER' ? 'domains:termination.handoverToDispatcher' : 'domains:termination.handoverToMaster', { name })}</p>}
      {!isAdmin && <p className="text-xs text-content-secondary" data-testid="termination-admin-only">{t('domains:termination.adminOnly')}</p>}
    </section>
  );
}
