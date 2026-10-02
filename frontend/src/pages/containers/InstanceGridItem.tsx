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
      className: i.role === 'MASTER' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300',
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
      iconColor={hc.iconColor ?? (i.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400')}
      iconBg={hc.iconBg ?? (i.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20')}
      statusDot={hc.statusDot}
      borderColor={hc.borderColor}
      tooltip={tooltip}
      title={i.name}
      badges={badges}
      footerLeft={`${i.domains?.length || 0} domains`}
    />
  );
}
