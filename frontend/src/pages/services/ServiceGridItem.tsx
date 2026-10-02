// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { ServerIcon } from '@heroicons/react/24/outline';
import { primaryBackendUrl } from '../../lib/backendDisplay';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { Service, ServiceStatus } from '../../types/models';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300',
  OFFLINE: 'bg-red-500/20 text-red-300',
  UNKNOWN: 'bg-gray-500/20 text-gray-300',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
};

export default function ServiceGridItem({ service: s }: { service: Service }) {
  const navigate = useNavigate();
  const url = primaryBackendUrl(s);
  const isOnline = s.status === 'ONLINE';

  const badges = [
    { label: s.status, className: statusColors[s.status] },
    ...(s.environment ? [{ label: s.environment, className: 'bg-surface-tertiary text-content-secondary' }] : []),
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/services/${s.id}`)}
      icon={ServerIcon}
      iconColor={isOnline ? 'text-green-400' : 'text-content-secondary'}
      iconBg={isOnline ? 'bg-green-500/20' : 'bg-surface-tertiary'}
      borderColor={isOnline ? 'border-green-500/30' : undefined}
      title={s.name}
      subtitle={url || undefined}
      badges={badges}
    />
  );
}
