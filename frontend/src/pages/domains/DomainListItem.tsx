// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon, BoltIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import { domainCardHealth, healthClasses, HEALTH_REASON_LABELS } from '../../lib/cardHealth';
import { localCheckBadgeSpec } from '../../lib/localCheck';
import type { DomainWithCounts } from './types';
import { certLockTone, type CertLockTone } from '../../lib/certLock';

interface Props { domain: DomainWithCounts }

const LOCK_BADGE: Record<CertLockTone, string> = { ok: 'badge-success', warn: 'badge-warning', bad: 'badge-danger', unknown: 'badge-neutral', none: 'badge-neutral' };

export default function DomainListItem({ domain: d }: Props) {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();
  const hasSyncError = d.syncStatus === 'SYNC_FAILED';
  const health = domainCardHealth(d);
  const hc = healthClasses(health.level);
  const tooltip = health.reasons.map(r => t(`common:health.${r}`, HEALTH_REASON_LABELS[r])).join(' · ') || undefined;

  const localCheck = localCheckBadgeSpec(d, t);
  const badges = [
    ...(hasSyncError ? [{ label: t('domains:syncFailed', 'Sync failed'), className: 'badge-danger', icon: ExclamationTriangleIcon }] : []),
    ...(d.certificateType && d.certificateType !== 'NONE' ? [{ label: d.certificateType === 'LETSENCRYPT' ? 'LE' : d.certificateType, className: LOCK_BADGE[certLockTone(d.certificateType, d.certCheckStatus)], icon: ShieldCheckIcon }] : []), // maison TLS: the lock's tone
    ...(d.dynHost?.enabled ? [{ label: 'DynHost', className: 'badge-info', icon: SignalIcon }] : []),
    ...(d.localZone ? [{ label: t('domains:detail.localDnsBadge'), className: 'bg-purple-500/20 text-purple-300', icon: BoltIcon }] : []),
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
