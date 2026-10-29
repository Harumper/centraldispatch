// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — the Termination tab of a domain: ONE form in three sections — Emission (type, ACME mode, hub / direct
 * issuance, as compact cards), Wildcards (DNS-01 only; « Synchronise » stays immediate), Termination (where TLS ends +
 * custody on a label / control grid, admin-only, refused under a WAF, framed as axis A only with its guide) — and a sticky
 * action bar: ONE save, ONE PUT /domains/:id (useAxisAForm). The same selectors as before, in their compact variant.
 * Lot T1: the termination section also says which cert agent(s) cover the domain (admin, Pro) — derived, never a
 * termination value; lot T3.2: attached / edited / detached there, by its own buttons (never by this form's save).
 */
import { Suspense, useEffect, type FormEvent, type ReactNode } from 'react';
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
import { useAxisAForm } from './useAxisAForm';
import { TerminationPill } from './tlsLook';
import { AgentCoverageMark, DomainAgentCoverage, domainBackends, useAgentCoverageShown } from './useAgentCoverage';
import type { DomainTls } from '../../lib/tlsHouse';
import type { AppSettings, CertificateType } from '../../types';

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

/** `onDirtyChange`: the page's « unsaved changes » guard (TlsDomainDetail) — the draft outlives a tab switch, not a leave. */
/** `onOpenTab`: the page's tab switch (TlsDomainDetail) — the guide's links to the Backends / Transit tabs (axis B). */
export default function TlsAxisA({ v, onDirtyChange, onOpenTab }: { v: DomainTls; onDirtyChange?: (dirty: boolean) => void; onOpenTab?: (tab: 'backends' | 'transit') => void }) {
  const { t } = useTranslation(['certificates', 'domains', 'common']);
  const d = v.domain;
  const f = useAxisAForm(d);
  useEffect(() => { onDirtyChange?.(f.dirty); }, [f.dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const { data: appSettings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  const { data: acmeStatus } = useAcmeStatus();
  const locked = isCertModeLocked({ localName: isLocalDomainName(d.name, appSettings?.dnsLocalSuffixes), localZone: d.localZone });
  const mode = locked ? 'DNS_WILDCARD' : f.formData.certMode;
  const le = f.formData.certificateType === 'LETSENCRYPT';
  const agentShown = useAgentCoverageShown();
  const submit = (e: FormEvent) => { e.preventDefault(); if (f.dirty) f.save.mutate(); };

  return (
    <form onSubmit={submit} className="space-y-6" data-testid="tls-axis-a">
      <Section id="emission" title={t('certificates:house.axisA.emission')} help={t('certificates:house.axisA.emissionHelp')}
        extra={<Link to={certSettingsPath('emission')} className="ml-auto text-xs text-link hover:text-link-hover" data-testid="tls-global-emission">{t('certificates:house.axisA.globalEmission')} →</Link>}>
        <label className="block max-w-sm space-y-1">
          <span className="block text-xs text-content-secondary">{t('domains:certificate.certificateType')}</span>
          <select value={f.formData.certificateType} onChange={(e) => f.setFormData({ ...f.formData, certificateType: e.target.value as CertificateType })} className={SELECT} data-testid="tls-cert-type">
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

      <Section id="termination" title={t('certificates:house.axisA.where')} help={t('certificates:house.axisA.terminationHelp')} extra={<><TerminationPill v={v} />{agentShown && <Suspense fallback={null}><AgentCoverageMark domainId={d.id} /></Suspense>}</>}>
        {agentShown && <Suspense fallback={null}><DomainAgentCoverage domainId={d.id} domainName={d.name} backends={domainBackends(v)} /></Suspense>}
        <TerminationGuide domainId={d.id} canMove={f.canMove} onOpenTab={onOpenTab} />
        {v.termination.handover && <p className="text-xs text-warning">{t('certificates:house.handover', { from: t(`certificates:house.termination.${v.termination.active}`), to: t(`certificates:house.termination.${v.termination.wish}`) })}</p>}
        {f.canMove
          ? <TerminationSection domain={d} embedded value={f.term} onChange={f.setTerm} />
          : <p className="text-xs text-content-secondary" data-testid="tls-termination-fixed">{t('certificates:house.axisA.masterOnly')}</p>}
      </Section>

      {f.dirty && (
        <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex flex-wrap items-center justify-end gap-3 rounded-b-xl border-t border-border bg-surface-secondary/95 px-6 py-3 backdrop-blur" data-testid="axis-a-bar">
          <span className="mr-auto text-sm text-content-secondary">{t('certificates:house.axisA.unsaved')}</span>
          <button type="button" onClick={f.reset} disabled={f.save.isPending} className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary" data-testid="tls-axis-cancel">{t('common:cancel')}</button>
          <button type="submit" disabled={f.save.isPending} className="px-4 py-2 bg-primary-700 hover:bg-primary-800 text-white rounded-lg text-sm disabled:opacity-50" data-testid="tls-axis-save">
            {f.save.isPending ? t('common:saving') : t('common:save')}
          </button>
        </div>
      )}
    </form>
  );
}
