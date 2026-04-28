import { useNavigate } from 'react-router-dom';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon, BoltIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { DomainWithCounts } from './types';

const statusColors: Record<string, string> = {
  ACTIVE: 'bg-green-500/20 text-green-300',
  INACTIVE: 'bg-gray-500/20 text-gray-300',
  ERROR: 'bg-red-500/20 text-red-300',
  PENDING_SYNC: 'bg-yellow-500/20 text-yellow-300',
};

interface DomainGridItemProps {
  domain: DomainWithCounts;
  hasLocalDns?: boolean;
}

export default function DomainGridItem({ domain: d, hasLocalDns }: DomainGridItemProps) {
  const navigate = useNavigate();
  const isActive = d.status === 'ACTIVE';

  const badges = [
    { label: d.status, className: statusColors[d.status] ?? '' },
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
      iconColor={isActive ? 'text-green-400' : 'text-gray-400'}
      iconBg={isActive ? 'bg-green-500/20' : 'bg-gray-500/20'}
      borderColor={isActive ? 'border-green-500/30' : undefined}
      title={d.name}
      subtitle={d.provider}
      badges={badges}
      footerLeft={`${d._count?.routes || 0} routes`}
      footerRight={`${d._count?.records || 0} DNS`}
    />
  );
}
