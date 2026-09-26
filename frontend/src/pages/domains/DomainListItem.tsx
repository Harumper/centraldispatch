import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon, BoltIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import { domainCardHealth, healthClasses, HEALTH_REASON_LABELS } from '../../lib/cardHealth';
import { localCheckBadgeSpec } from '../../lib/localCheck';
import type { DomainWithCounts } from './types';

const providerColors: Record<string, string> = {
  OVH: 'bg-blue-500/20 text-blue-300', CLOUDFLARE: 'bg-orange-500/20 text-orange-300',
  MANUAL: 'bg-gray-500/20 text-gray-300', LOCAL: 'bg-purple-500/20 text-purple-300',
};

interface Props { domain: DomainWithCounts }

export default function DomainListItem({ domain: d }: Props) {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();
  const hasSyncError = d.syncStatus === 'SYNC_FAILED';
  const health = domainCardHealth(d);
  const hc = healthClasses(health.level);
  const tooltip = health.reasons.map(r => t(`common:health.${r}`, HEALTH_REASON_LABELS[r])).join(' · ') || undefined;

  const localCheck = localCheckBadgeSpec(d, t);
  const badges = [
    { label: d.provider, className: providerColors[d.provider] ?? '' },
    ...(hasSyncError ? [{ label: t('domains:syncFailed', 'Sync failed'), className: 'bg-red-500/20 text-red-300', icon: ExclamationTriangleIcon }] : []),
    ...(d.certificateType && d.certificateType !== 'NONE' ? [{ label: d.certificateType === 'LETSENCRYPT' ? 'LE' : d.certificateType, className: 'bg-green-500/20 text-green-300', icon: ShieldCheckIcon }] : []),
    ...(d.dynHost?.enabled ? [{ label: 'DynHost', className: 'bg-cyan-500/20 text-cyan-300', icon: SignalIcon }] : []),
    ...(d.localZone ? [{ label: 'Local DNS', className: 'bg-purple-500/20 text-purple-300', icon: BoltIcon }] : []),
    ...(localCheck ? [localCheck] : []),
  ];

  const meta = [
    `${d._count?.routes || 0} routes`,
    `${d._count?.records || 0} DNS`,
    ...(d.traefik ? [d.traefik.name] : []),
    ...(d.dynHost?.lastIp ? [`IP: ${d.dynHost.lastIp}`] : []),
  ];

  return (
    <DataViewListItem
      onClick={() => navigate(`/domains/${d.id}`)}
      icon={GlobeAltIcon}
      iconColor={hc.iconColor ?? 'text-content-secondary'}
      iconBg={hc.iconBg ?? 'bg-surface-tertiary'}
      statusDot={hc.statusDot}
      borderColor={hc.borderColor}
      tooltip={tooltip}
      title={d.name}
      badges={badges}
      meta={meta}
      detailTo={`/domains/${d.id}`}
    />
  );
}
