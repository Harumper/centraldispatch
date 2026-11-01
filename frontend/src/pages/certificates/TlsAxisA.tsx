// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — a domain's TLS forms, ONE draft (useAxisAForm, owned by the page) shown in two tabs (lot IA-1a):
 *  - part « certificate » (the Certificate tab): « This domain's certificate » (type, ACME mode, hub / direct issuance,
 *    compact cards) and the Wildcards (DNS-01 only; « Synchronise » stays immediate);
 *  - part « termination » (the Termination tab): where TLS ends + custody (admin-only, refused under a WAF) with its
 *    guide — and, lot T1 / T3.2, the cert agents covering the domain (their own buttons, never this draft's save).
 * The save is the page's ONE bar (AxisSaveBar): ONE PUT /domains/:id with what changed in either tab — unchanged.
 */
import { Suspense, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { certSettingsPath } from '../../lib/settingsSections';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '../../services/api';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import { certModeWarnings, isCertModeLocked, perHostCertCount } from '../../lib/certMode';
import { isLocalDomainName } from '../domains/wizard/localDomain';
import CertModeSelector from '../domains/CertModeSelector';
import IssuanceModeSelector from '../domains/IssuanceModeSelector';
import WildcardSansSection from '../domains/WildcardSansSection';
import TerminationSection from '../domains/TerminationSection';
import TerminationGuide from './TerminationGuide';
import BackendHopQ2 from './BackendHopQ2';
import type { AxisAForm } from './useAxisAForm';
import { TerminationPill } from './tlsLook';
import { AgentCoverageMark, DomainAgentCoverage, HostPassthrough, domainBackends, useAgentCoverageShown } from './useAgentCoverage';
import type { DomainTls } from '../../lib/tlsHouse';
import type { AppSettings, CertificateType } from '../../types';

/** Lot IA-1a (H2): the certificate type's control — the « no TLS » notice of the same tab brings the user to it. */
export const CERT_TYPE_ID = 'tls-cert-type';
const SELECT = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

function Section({ id, title, help, extra, children }: { id: string; title: string; help: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 pb-6 border-b border-border/50 last-of-type:border-b-0" data-testid={`axis-a-${id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold text-content-primary">{title}</h4>{extra}
      </div>
      <p className="-mt-2 text-xs text-content-muted">{help}</p>
      {children}
    </section>
  );
}

export type AxisPart = 'certificate' | 'termination';
interface Props { v: DomainTls; f: AxisAForm; part: AxisPart; onOpenTab?: (tab: 'diagnostic') => void }

/** `f`: the page's ONE draft; `part`: which tab shows it; `onOpenTab`: the guide's link to the Diagnostic tab. */
export default function TlsAxisA({ v, f, part, onOpenTab }: Props) {
  const { t } = useTranslation(['certificates', 'domains', 'common']);
  const d = v.domain;
  const { data: appSettings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  const { data: acmeStatus } = useAcmeStatus();
  const locked = isCertModeLocked({ localName: isLocalDomainName(d.name, appSettings?.dnsLocalSuffixes), localZone: d.localZone });
  const mode = locked ? 'DNS_WILDCARD' : f.formData.certMode;
  const le = f.formData.certificateType === 'LETSENCRYPT';
  const agentShown = useAgentCoverageShown();
  const submit = (e: FormEvent) => { e.preventDefault(); if (f.dirty) f.save.mutate(); };

  if (part === 'termination') {
    // Lots IA-2a/2b — ONE block, two questions: Q1 where the public TLS is decrypted (tlsTermination, this draft); Q2 how
    // the traffic reaches the backend — per service (read + links: set on each service) and, the domain's lever, the cert
    // agent (« re-encrypted, certificate installed by an agent »: its own routes, admin). Storage stays apart: no AGENT
    // value in tlsTermination, ever. Lot passthrough P4: per HOST, the backend may end the public TLS (its own section).
    return (
      <form onSubmit={submit} className="space-y-6" data-testid="tls-axis-termination">
        <Section id="termination" title={t('certificates:house.axisA.unifiedTitle')} help={t('certificates:house.axisA.terminationHelp')}>
          <TerminationGuide domainId={d.id} canMove={f.canMove} onOpenTab={onOpenTab} />
          <div className="space-y-2" data-testid="termination-q1-block">
            <div className="flex flex-wrap items-center gap-2"><h5 className="text-sm font-medium text-content-primary">{t('certificates:house.axisA.q1')}</h5><TerminationPill v={v} /></div>
            {v.termination.handover && <p className="text-xs text-warning">{t('certificates:house.handover', { from: t(`certificates:house.termination.${v.termination.active}`), to: t(`certificates:house.termination.${v.termination.wish}`) })}</p>}
            <TerminationSection domain={d} value={f.term} onChange={f.setTerm} draft={{ certificateType: f.formData.certificateType, certMode: mode }} />
          </div>
          <div className="space-y-2" data-testid="termination-q2-block">
            <div className="flex flex-wrap items-center gap-2"><h5 className="text-sm font-medium text-content-primary">{t('certificates:house.axisA.q2')}</h5>{agentShown && <Suspense fallback={null}><AgentCoverageMark domainId={d.id} /></Suspense>}</div>
            {/* per service — read + links (set on each service); the domain's lever — the cert agent (its own routes, admin, Pro) */}
            <BackendHopQ2 v={v} onOpenTab={onOpenTab} />
            {agentShown && <Suspense fallback={null}><DomainAgentCoverage domainId={d.id} domainName={d.name} backends={domainBackends(v)} /></Suspense>}
          </div>
          {/* lot passthrough P4: per host, ADDED to Q1's edge (never a termination value); once an agent is attached (Q2) */}
          {agentShown && <Suspense fallback={null}><HostPassthrough domainId={d.id} domainName={d.name} routes={f.routes} /></Suspense>}
        </Section>
      </form>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-6" data-testid="tls-axis-certificate">
      <Section id="emission" title={t('certificates:house.axisA.emission')} help={t('certificates:house.axisA.emissionHelp')}
        extra={<Link to={certSettingsPath('emission')} className="ml-auto text-xs text-link hover:text-link-hover" data-testid="tls-global-emission">{t('certificates:house.axisA.globalEmission')} →</Link>}>
        <label className="block max-w-sm space-y-1">
          <span className="block text-xs text-content-secondary">{t('domains:certificate.certificateType')}</span>
          <select id={CERT_TYPE_ID} value={f.formData.certificateType} onChange={(e) => f.setFormData({ ...f.formData, certificateType: e.target.value as CertificateType })} className={SELECT} data-testid="tls-cert-type">
            <option value="LETSENCRYPT">Let&apos;s Encrypt</option>
            <option value="NONE">{t('common:none')}</option>
          </select>
        </label>
        {le && <CertModeSelector compact value={mode} locked={locked} certCount={perHostCertCount(f.routes)} idPrefix="tls-cert-mode"
          warnings={certModeWarnings({ certMode: mode, routes: f.routes, dns01Configured: acmeStatus?.dns01Configured })}
          onChange={(certMode) => f.setFormData({ ...f.formData, certMode })} />}
        {le && <IssuanceModeSelector compact immediateHint={t('certificates:house.axisA.immediate')} domainName={d.name} certMode={mode} locked={locked} value={f.formData.acmeCredentialId} idPrefix="tls-issuance"
          onChange={(acmeCredentialId) => f.setFormData({ ...f.formData, acmeCredentialId })} />}
      </Section>

      {le && mode === 'DNS_WILDCARD' && (
        <Section id="wildcards" title={t('certificates:house.axisA.wildcards')} help={t('certificates:house.axisA.wildcardsHelp')}>
          <WildcardSansSection formData={f.formData} setFormData={f.setFormData} editingDomain={d}
            wildcardAnalysis={f.analysis} isAnalyzingWildcards={f.analyzing} onSyncWildcards={() => f.sync.mutate()} isSyncingWildcards={f.sync.isPending}
            immediateHint={t('certificates:house.axisA.immediate')} />
        </Section>
      )}
    </form>
  );
}
