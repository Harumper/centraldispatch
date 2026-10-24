// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, level 2 — /certificates/domain/:id: a domain's TLS on the SAME detail pattern as the domain and container
 * pages (DetailLayout: back, title, badges, actions, a tab bar, one panel per tab). The TLS home OWNS the Certificates
 * (TlsCertBlock: re-check, renew, ACME logs) and Termination (TlsAxisA: which certificate, where TLS ends) tabs, and
 * the Transit (every path from the Internet to the backends, `#transit-tls`); it only SHOWS, with a link, the WAF
 * (DomainWafTab) and the Backends (axis B). `?tab=` deep-links to a tab.
 * Lot C — the WafDetail panel pattern: a card per panel (card=false), each panel mounted on its first visit then only
 * hidden (a Termination draft survives a tab switch; the transit graph is first laid out visible), and leaving the page
 * with an unsaved draft asks first (a browser unload warns).
 */
import { useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon, ArrowsRightLeftIcon, DocumentCheckIcon, GlobeAltIcon, ServerStackIcon, ShieldCheckIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline';
import DetailLayout from '../../components/DetailLayout';
import { useConfirm } from '../../hooks/useConfirm';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import DomainWafTab from '../domains/DomainWafTab';
import { useTlsHouse } from './useTlsHouse';
import { CertPill, TerminationPill, WafPill, BackendPill } from './tlsLook';
import TlsCertBlock from './TlsCertBlock';
import TlsAxisA from './TlsAxisA';
import TlsBackendsPanel from './TlsBackendsPanel';
import TransitTlsSection from '../domains/transit/TransitTlsSection';

type TabKey = 'certificates' | 'termination' | 'transit' | 'waf' | 'backends';
const TABS: Array<{ key: TabKey; icon: typeof GlobeAltIcon }> = [
  { key: 'certificates', icon: DocumentCheckIcon }, { key: 'termination', icon: ShieldCheckIcon }, { key: 'transit', icon: ArrowsRightLeftIcon },
  { key: 'waf', icon: ShieldExclamationIcon }, { key: 'backends', icon: ServerStackIcon },
];

export default function TlsDomainDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation(['certificates', 'common']);
  const [params] = useSearchParams();
  const { hash } = useLocation();
  // `#transit-tls` (the canvas lock, the posture badge, the toolbar) opens the Transit tab even without `?tab=`
  const asked = params.get('tab') ?? (hash === '#transit-tls' ? 'transit' : null);
  const [tab, setTab] = useState<TabKey>(TABS.some((x) => x.key === asked) ? asked as TabKey : 'certificates');
  const [visited, setVisited] = useState<ReadonlySet<TabKey>>(() => new Set([tab]));
  const open = (k: TabKey) => { setTab(k); setVisited((s) => (s.has(k) ? s : new Set(s).add(k))); };
  const [dirty, setDirty] = useState(false); // an unsaved Termination draft
  useUnsavedChanges(dirty);
  const confirm = useConfirm();
  const leaveTo = async (to: string) => {
    if (dirty && !(await confirm({ title: t('house.unsavedTitle'), message: t('house.unsavedText'), confirmLabel: t('house.unsavedConfirm'), variant: 'warning' }))) return;
    navigate(to);
  };
  const guard = (to: string) => (e: MouseEvent) => { if (dirty) { e.preventDefault(); void leaveTo(to); } };
  const { views, isLoading } = useTlsHouse();
  const v = views.find((x) => x.domain.id === id);
  const back = { label: t('house.back'), onClick: () => void leaveTo('/certificates') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!v) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;
  return (
    <DetailLayout back={back} title={v.domain.name} card={false}
      icon={<div className="p-3 rounded-xl bg-accent-bg"><GlobeAltIcon className="h-7 w-7 text-accent" /></div>}
      badges={<span className="inline-flex flex-wrap items-center gap-1.5"><CertPill v={v} /><TerminationPill v={v} /><WafPill v={v} /><BackendPill v={v} /></span>}
      actions={<Link to={`/domains/${v.domain.id}`} onClick={guard(`/domains/${v.domain.id}`)} data-testid="tls-open-domain" className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover">{t('house.openDomain')} <ArrowTopRightOnSquareIcon className="h-4 w-4" /></Link>}
      tabs={{ items: TABS.map(({ key, icon }) => ({ key, icon, label: t(`house.tab.${key}`) })), active: tab, onChange: (k) => open(k as TabKey) }}>
      <Panel k="certificates" tab={tab} visited={visited} testId="tls-block-cert"><TlsCertBlock v={v} /></Panel>
      <Panel k="termination" tab={tab} visited={visited} testId="tls-block-termination"><TlsAxisA v={v} onDirtyChange={setDirty} onOpenTab={open} /></Panel>
      <Panel k="transit" tab={tab} visited={visited}><TransitTlsSection domain={v.domain} /></Panel>
      <Panel k="waf" tab={tab} visited={visited} testId="tls-block-waf"><DomainWafTab domain={v.domain} /></Panel>
      <Panel k="backends" tab={tab} visited={visited}><TlsBackendsPanel v={v} /></Panel>
    </DetailLayout>
  );
}

/** One tab's card: mounted on its first visit, then only hidden — never unmounted while the page lives. */
function Panel({ k, tab, visited, testId, children }: { k: TabKey; tab: TabKey; visited: ReadonlySet<TabKey>; testId?: string; children: ReactNode }) {
  if (!visited.has(k)) return null;
  return <div hidden={tab !== k} data-testid={testId} className="bg-surface-secondary rounded-xl border border-border p-6">{children}</div>;
}
