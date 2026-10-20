// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerIcon } from '@heroicons/react/24/outline';
import { primaryBackendUrl } from '../../lib/backendDisplay';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { Service, ServiceStatus } from '../../types/models';
import type { ServicePosture } from '../../lib/servicePosture';
import { postureLook, usePostureLabel } from './postureLook';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'badge-success',
  OFFLINE: 'badge-danger',
  UNKNOWN: 'badge-neutral',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
};

export default function ServiceGridItem({ service: s, posture, reco }: { service: Service; posture?: ServicePosture; reco?: 'alert' | 'upgrade' | null }) {
  const postureLabel = usePostureLabel();
  const { t } = useTranslation('services');
  const navigate = useNavigate();
  const url = primaryBackendUrl(s);
  const isOnline = s.status === 'ONLINE';

  const badges = [
    { label: s.status, className: statusColors[s.status] },
    ...(s.environment ? [{ label: s.environment, className: 'bg-surface-tertiary text-content-secondary' }] : []),
    // Track 2 brique 1: the weakest TLS posture (the list row has the detailed, clickable badge)
    ...(posture ? [{ label: `${postureLook(posture.head, posture.weakest).glyph} ${postureLabel(posture.head, posture.weakest)}`, className: `border ${postureLook(posture.head, posture.weakest).cls}` }] : []),
    ...(reco ? [{ label: t(`reco.chip.${reco}`), className: reco === 'alert' ? 'badge-danger' : 'badge-info' }] : []), // brique 5
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/services/${s.id}`)}
      icon={ServerIcon}
      iconColor={isOnline ? 'text-green-400' : 'text-content-secondary'}
      iconBg={isOnline ? 'bg-success-bg' : 'bg-surface-tertiary'}
      borderColor={isOnline ? 'border-success-border' : undefined}
      title={s.name}
      subtitle={url || undefined}
      badges={badges}
    />
  );
}
