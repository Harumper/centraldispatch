// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { ServerIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { primaryBackendUrl } from '../../lib/backendDisplay';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import type { Service, ServiceStatus } from '../../types/models';
import type { ServicePosture } from '../../lib/servicePosture';
import PostureBadge from './PostureBadge';
import PostureRecoChip from './PostureRecoChip';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'badge-success', OFFLINE: 'badge-danger',
  UNKNOWN: 'badge-neutral', MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
};
const envColors: Record<string, string> = {
  production: 'badge-danger', staging: 'bg-yellow-500/20 text-yellow-300',
  development: 'bg-blue-500/20 text-blue-300', testing: 'bg-purple-500/20 text-purple-300',
};

interface Props { service: Service; posture?: ServicePosture; reco?: 'alert' | 'upgrade' | null; onHealthCheck?: (id: string) => void; isHealthChecking?: boolean }

export default function ServiceListItem({ service: s, posture, reco, onHealthCheck, isHealthChecking }: Props) {
  const navigate = useNavigate();
  const url = primaryBackendUrl(s);
  const routeCount = (s as Service & { _count?: { routes?: number } })._count?.routes || s.routes?.length || 0;
  const isOnline = s.status === 'ONLINE';

  const badges = [
    { label: s.status, className: statusColors[s.status] },
    ...(s.environment ? [{ label: s.environment, className: envColors[s.environment] ?? 'bg-surface-tertiary text-content-secondary' }] : []),
  ];

  const meta = [
    ...(url ? [url] : []),
    `${routeCount} route${routeCount !== 1 ? 's' : ''}`,
  ];

  return (
    <DataViewListItem
      onClick={() => navigate(`/services/${s.id}`)}
      icon={ServerIcon}
      iconColor={isOnline ? 'text-green-400' : 'text-content-secondary'}
      iconBg={isOnline ? 'bg-success-bg' : 'bg-surface-tertiary'}
      borderColor={isOnline ? 'border-success-border' : 'border-border'}
      title={s.name}
      badges={badges}
      titleExtra={posture && <span className="inline-flex flex-wrap items-center gap-1"><PostureBadge posture={posture} /><PostureRecoChip serviceId={s.id} summary={reco} /></span>}
      meta={meta}
      tags={s.tags}
      detailTo={`/services/${s.id}`}
      primaryAction={onHealthCheck ? { label: 'Health', icon: ArrowPathIcon, onClick: () => onHealthCheck(s.id), disabled: isHealthChecking, spinning: isHealthChecking } : undefined}
    />
  );
}
