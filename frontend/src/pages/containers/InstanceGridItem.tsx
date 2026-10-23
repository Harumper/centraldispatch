// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import { instanceCardHealth, healthClasses, instanceStatusBadgeClass, HEALTH_REASON_LABELS } from '../../lib/cardHealth';
import type { TraefikInstance } from '../../types/models';

export default function InstanceGridItem({ instance: i }: { instance: TraefikInstance }) {
  const { t } = useTranslation(['common']);
  const navigate = useNavigate();
  const health = instanceCardHealth(i);
  const hc = healthClasses(health.level);
  const tooltip = health.reasons.map(r => t(`common:health.${r}`, HEALTH_REASON_LABELS[r])).join(' · ') || undefined;

  const badges = [
    {
      label: i.role,
      className: i.role === 'MASTER' ? 'badge-cat-purple' : 'badge-cat-blue',
    },
    {
      label: i.status,
      className: instanceStatusBadgeClass(i.status),
    },
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/containers/${i.id}`)}
      icon={ServerStackIcon}
      iconColor={hc.iconColor ?? (i.role === 'MASTER' ? 'text-cat-purple-accent' : 'text-cat-blue-accent')}
      iconBg={hc.iconBg ?? (i.role === 'MASTER' ? 'bg-cat-purple-badge' : 'bg-cat-blue-badge')}
      statusDot={hc.statusDot}
      borderColor={hc.borderColor}
      tooltip={tooltip}
      title={i.name}
      badges={badges}
      footerLeft={`${i.domains?.length || 0} domains`}
    />
  );
}
