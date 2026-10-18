// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon, BoltIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import { domainCardHealth, healthClasses, HEALTH_REASON_LABELS } from '../../lib/cardHealth';
import { localCheckBadgeSpec } from '../../lib/localCheck';
import type { DomainWithCounts } from './types';
import { certLockTone, type CertLockTone } from '../../lib/certLock';

interface DomainGridItemProps {
  domain: DomainWithCounts;
}

const LOCK_BADGE: Record<CertLockTone, string> = { ok: 'badge-success', warn: 'badge-warning', bad: 'badge-danger', unknown: 'badge-neutral', none: 'badge-neutral' };

export default function DomainGridItem({ domain: d }: DomainGridItemProps) {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();
  const hasSyncError = d.syncStatus === 'SYNC_FAILED';
  const health = domainCardHealth(d);
  const hc = healthClasses(health.level);
  const tooltip = health.reasons.map(r => t(`common:health.${r}`, HEALTH_REASON_LABELS[r])).join(' · ') || undefined;

  const localCheck = localCheckBadgeSpec(d, t);
  const badges = [
    ...(hasSyncError
      ? [{ label: t('domains:syncFailed', 'Sync failed'), className: 'badge-danger', icon: ExclamationTriangleIcon }]
      : []),
    ...(d.certificateType && d.certificateType !== 'NONE'
      ? [{ label: 'TLS', className: LOCK_BADGE[certLockTone(d.certificateType, d.certCheckStatus)], icon: ShieldCheckIcon }] // maison TLS: the lock's tone
      : []),
    ...(d.dynHost?.enabled
      ? [{ label: 'DH', className: 'badge-info', icon: SignalIcon }]
      : []),
    ...(d.localZone
      ? [{ label: t('domains:detail.localBadgeShort'), className: 'bg-purple-500/20 text-purple-300', icon: BoltIcon }]
      : []),
    ...(localCheck ? [localCheck] : []),
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/domains/${d.id}`)}
      icon={GlobeAltIcon}
      iconColor={hc.iconColor ?? 'text-content-secondary'}
      iconBg={hc.iconBg ?? 'bg-surface-tertiary'}
      statusDot={hc.statusDot}
      borderColor={hc.borderColor}
      tooltip={tooltip}
      title={d.name}
      badges={badges}
      footerLeft={`${d._count?.routes || 0} routes`}
      footerRight={`${d._count?.records || 0} DNS`}
    />
  );
}
