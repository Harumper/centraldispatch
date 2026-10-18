// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, level 2 — /certificates/domain/:id: a domain's TLS on the SAME detail pattern as the domain and container
 * pages (DetailLayout: back, title, badges, actions, a tab bar, one panel per tab). The TLS home OWNS the Certificates
 * (TlsCertBlock: re-check, renew, ACME logs) and Termination (TlsAxisA: which certificate, where TLS ends) tabs, and
 * the Transit (every path from the Internet to the backends, `#transit-tls`); it only SHOWS, with a link, the WAF
 * (DomainWafTab) and the Backends (axis B). `?tab=` deep-links to a tab.
 */
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon, ArrowsRightLeftIcon, DocumentCheckIcon, GlobeAltIcon, ServerStackIcon, ShieldCheckIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline';
import DetailLayout from '../../components/DetailLayout';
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
  const { views, isLoading } = useTlsHouse();
  const v = views.find((x) => x.domain.id === id);
  const back = { label: t('house.back'), onClick: () => navigate('/certificates') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!v) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;
  return (
    <DetailLayout back={back} title={v.domain.name} subtitle={t('house.detailSubtitle')}
      icon={<div className="p-3 rounded-xl bg-info-bg"><GlobeAltIcon className="h-7 w-7 text-info" /></div>}
      badges={<span className="inline-flex flex-wrap items-center gap-1.5"><CertPill v={v} /><TerminationPill v={v} /><WafPill v={v} /><BackendPill v={v} /></span>}
      actions={<Link to={`/domains/${v.domain.id}`} data-testid="tls-open-domain" className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover">{t('house.openDomain')} <ArrowTopRightOnSquareIcon className="h-4 w-4" /></Link>}
      tabs={{ items: TABS.map(({ key, icon }) => ({ key, icon, label: t(`house.tab.${key}`) })), active: tab, onChange: (k) => setTab(k as TabKey) }}>
      {tab === 'certificates' && <div data-testid="tls-block-cert"><TlsCertBlock v={v} /></div>}
      {tab === 'termination' && <div data-testid="tls-block-termination"><TlsAxisA v={v} /></div>}
      {tab === 'transit' && <TransitTlsSection domain={v.domain} />}
      {tab === 'waf' && <div data-testid="tls-block-waf"><DomainWafTab domain={v.domain} /></div>}
      {tab === 'backends' && <TlsBackendsPanel v={v} />}
    </DetailLayout>
  );
}
