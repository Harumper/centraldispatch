import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon, BoltIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { DomainWithCounts } from './types';

interface DomainGridItemProps {
  domain: DomainWithCounts;
  hasLocalDns?: boolean;
}

export default function DomainGridItem({ domain: d, hasLocalDns }: DomainGridItemProps) {
  const { t } = useTranslation(['domains']);
  const navigate = useNavigate();
  const hasSyncError = d.syncStatus === 'SYNC_FAILED';

  const badges = [
    ...(hasSyncError
      ? [{ label: t('domains:syncFailed', 'Sync failed'), className: 'bg-red-500/20 text-red-300', icon: ExclamationTriangleIcon }]
      : []),
    ...(d.certificateType && d.certificateType !== 'NONE'
      ? [{ label: 'TLS', className: 'bg-green-500/20 text-green-300', icon: ShieldCheckIcon }]
      : []),
    ...(d.dynHost?.enabled
      ? [{ label: 'DH', className: 'bg-cyan-500/20 text-cyan-300', icon: SignalIcon }]
      : []),
    ...(hasLocalDns
      ? [{ label: 'Local', className: 'bg-purple-500/20 text-purple-300', icon: BoltIcon }]
      : []),
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/domains/${d.id}`)}
      icon={GlobeAltIcon}
      iconColor={hasSyncError ? 'text-red-400' : 'text-content-secondary'}
      iconBg={hasSyncError ? 'bg-red-500/20' : 'bg-surface-tertiary'}
      borderColor={hasSyncError ? 'border-red-500/30' : undefined}
      title={d.name}
      subtitle={d.provider}
      badges={badges}
      footerLeft={`${d._count?.routes || 0} routes`}
      footerRight={`${d._count?.records || 0} DNS`}
    />
  );
}
