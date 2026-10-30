// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, level 2 — /certificates/domain/:id: a domain's TLS on the SAME detail pattern as the domain and container
 * pages (DetailLayout: back, title, badges, actions, a tab bar, one panel per tab). Lot IA-1a — FOUR tabs, the user's four
 * questions: Certificate (its state — TlsCertBlock: re-check, renew, ACME logs — and this domain's certificate form),
 * Termination (where TLS ends, the cert agents covering it), Protections (WAF, lan-only, redirections — read + links)
 * and Diagnostic (the Transit graph + the backends' posture — read + links). The header pills open their tab. The
 * Certificate and Termination tabs share ONE draft (useAxisAForm, owned here) saved by ONE bar: the same single
 * PUT /domains/:id as before. `?tab=` deep-links; the former tab keys (certificates / transit / backends / waf) still land.
 * Lot C — the WafDetail panel pattern: a card per panel (card=false), each panel mounted on its first visit then only
 * hidden (the transit graph is first laid out visible), and leaving the page with an unsaved draft asks first.
 */
import { Suspense, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon, ArrowsRightLeftIcon, DocumentCheckIcon, GlobeAltIcon, ShieldCheckIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline';
import DetailLayout from '../../components/DetailLayout';
import { useConfirm } from '../../hooks/useConfirm';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import DomainWafTab from '../domains/DomainWafTab';
import { useTlsHouse } from './useTlsHouse';
import { useAxisAForm } from './useAxisAForm';
import { CertPill, TerminationPill, WafPill, BackendPill } from './tlsLook';
import { AgentCoverageMark, useAgentCoverageShown } from './useAgentCoverage';
import TlsCertBlock from './TlsCertBlock';
import TlsAxisA from './TlsAxisA';
import AxisSaveBar from './AxisSaveBar';
import TlsBackendsPanel from './TlsBackendsPanel';
import TransitTlsSection from '../domains/transit/TransitTlsSection';
import type { DomainTls } from '../../lib/tlsHouse';

export type TabKey = 'certificate' | 'termination' | 'protections' | 'diagnostic';
const TABS: Array<{ key: TabKey; icon: typeof GlobeAltIcon }> = [
  { key: 'certificate', icon: DocumentCheckIcon }, { key: 'termination', icon: ShieldCheckIcon },
  { key: 'protections', icon: ShieldExclamationIcon }, { key: 'diagnostic', icon: ArrowsRightLeftIcon },
];
/** The former tab keys (bookmarks, older links) → their tab now. */
const FORMER: Record<string, TabKey> = { certificates: 'certificate', transit: 'diagnostic', backends: 'diagnostic', waf: 'protections' };
const tabOf = (asked: string | null): TabKey => (TABS.some((x) => x.key === asked) ? asked as TabKey : (asked && FORMER[asked]) || 'certificate');

export default function TlsDomainDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation(['certificates', 'common']);
  const navigate = useNavigate();
  const { views, isLoading } = useTlsHouse();
  const v = views.find((x) => x.domain.id === id);
  const back = { label: t('house.back'), onClick: () => navigate('/certificates') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!v) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;
  return <DomainTlsTabs v={v} />;
}

/** The loaded page: it owns the domain's ONE TLS draft (both forms' tabs), hence a component of its own (hooks after loading). */
function DomainTlsTabs({ v }: { v: DomainTls }) {
  const navigate = useNavigate();
  const { t } = useTranslation(['certificates', 'common']);
  const [params] = useSearchParams();
  const { hash } = useLocation();
  // `#transit-tls` (the canvas lock, the posture badge, the toolbar) opens the Diagnostic tab even without `?tab=`
  const [tab, setTab] = useState<TabKey>(() => tabOf(params.get('tab') ?? (hash === '#transit-tls' ? 'diagnostic' : null)));
  const [visited, setVisited] = useState<ReadonlySet<TabKey>>(() => new Set([tab]));
  const open = (k: TabKey) => { setTab(k); setVisited((s) => (s.has(k) ? s : new Set(s).add(k))); };
  const f = useAxisAForm(v.domain);
  useUnsavedChanges(f.dirty);
  const confirm = useConfirm();
  const leaveTo = async (to: string) => {
    if (f.dirty && !(await confirm({ title: t('house.unsavedTitle'), message: t('house.unsavedText'), confirmLabel: t('house.unsavedConfirm'), variant: 'warning' }))) return;
    navigate(to);
  };
  const guard = (to: string) => (e: MouseEvent) => { if (f.dirty) { e.preventDefault(); void leaveTo(to); } };
  const agentShown = useAgentCoverageShown();
  const pill = (k: TabKey, node: ReactNode) => (
    <button type="button" onClick={() => open(k)} className="rounded focus:outline-none focus:ring-2 focus:ring-primary-500/50" title={t(`house.tab.${k}`)} data-testid={`tls-pill-open-${k}`}>{node}</button>
  );
  return (
    <DetailLayout back={{ label: t('house.back'), onClick: () => void leaveTo('/certificates') }} title={v.domain.name} card={false}
      icon={<div className="p-3 rounded-xl bg-accent-bg"><GlobeAltIcon className="h-7 w-7 text-accent" /></div>}
      badges={<span className="inline-flex flex-wrap items-center gap-1.5">
        {pill('certificate', <CertPill v={v} />)}{pill('termination', <TerminationPill v={v} />)}
        {agentShown && <Suspense fallback={null}>{pill('termination', <AgentCoverageMark domainId={v.domain.id} />)}</Suspense>}
        {pill('protections', <WafPill v={v} />)}{pill('diagnostic', <BackendPill v={v} />)}
      </span>}
      actions={<Link to={`/domains/${v.domain.id}`} onClick={guard(`/domains/${v.domain.id}`)} data-testid="tls-open-domain" className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover">{t('house.openDomain')} <ArrowTopRightOnSquareIcon className="h-4 w-4" /></Link>}
      tabs={{ items: TABS.map(({ key, icon }) => ({ key, icon, label: t(`house.tab.${key}`) })), active: tab, onChange: (k) => open(k as TabKey) }}>
      <Panel k="certificate" tab={tab} visited={visited} testId="tls-block-cert"><div className="space-y-6"><TlsCertBlock v={v} /><TlsAxisA v={v} f={f} part="certificate" /></div></Panel>
      <Panel k="termination" tab={tab} visited={visited} testId="tls-block-termination"><TlsAxisA v={v} f={f} part="termination" onOpenTab={open} /></Panel>
      <Panel k="protections" tab={tab} visited={visited} testId="tls-block-protections"><DomainWafTab domain={v.domain} /></Panel>
      <Panel k="diagnostic" tab={tab} visited={visited} testId="tls-block-diagnostic"><div className="space-y-6"><TransitTlsSection domain={v.domain} /><TlsBackendsPanel v={v} /></div></Panel>
      {(tab === 'certificate' || tab === 'termination') && <AxisSaveBar f={f} />}
    </DetailLayout>
  );
}

/** One tab's card: mounted on its first visit, then only hidden — never unmounted while the page lives. */
function Panel({ k, tab, visited, testId, children }: { k: TabKey; tab: TabKey; visited: ReadonlySet<TabKey>; testId?: string; children: ReactNode }) {
  if (!visited.has(k)) return null;
  return <div hidden={tab !== k} data-testid={testId} className="bg-surface-secondary rounded-xl border border-border p-6">{children}</div>;
}
