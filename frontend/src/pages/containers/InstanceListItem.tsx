// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon, ArrowPathIcon, CommandLineIcon } from '@heroicons/react/24/outline';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import { instanceCardHealth, healthClasses, instanceStatusBadgeClass, HEALTH_REASON_LABELS } from '../../lib/cardHealth';
import type { TraefikInstance } from '../../types/models';

interface Props { instance: TraefikInstance; onDeploy?: (id: string) => void; onLogs?: (i: TraefikInstance) => void }

const roleColors: Record<string, string> = { MASTER: 'badge-cat-purple', DISPATCHER: 'badge-cat-blue' };

export default function InstanceListItem({ instance: i, onDeploy, onLogs }: Props) {
  const { t } = useTranslation(['containers', 'common']);
  const navigate = useNavigate();
  const health = instanceCardHealth(i);
  const hc = healthClasses(health.level);
  const tooltip = health.reasons.map(r => t(`common:health.${r}`, HEALTH_REASON_LABELS[r])).join(' · ') || undefined;

  const meta = [
    ...(i.description ? [i.description] : []),
    ...(i.role === 'MASTER' ? [`HTTP:${i.httpPort}`, `HTTPS:${i.httpsPort}`] : []),
    ...(i.containerName ? [i.containerName] : []),
    `${i.domains?.length || 0} domains`,
  ];

  return (
    <DataViewListItem
      onClick={() => navigate(`/containers/${i.id}`)}
      icon={ServerStackIcon}
      iconColor={hc.iconColor ?? (i.role === 'MASTER' ? 'text-cat-purple-accent' : 'text-cat-blue-accent')}
      iconBg={hc.iconBg ?? (i.role === 'MASTER' ? 'bg-cat-purple-badge' : 'bg-cat-blue-badge')}
      statusDot={hc.statusDot}
      borderColor={hc.borderColor}
      tooltip={tooltip}
      title={i.name}
      badges={[
        { label: i.role, className: roleColors[i.role] ?? 'badge-neutral' },
        { label: i.status, className: instanceStatusBadgeClass(i.status) },
      ]}
      meta={meta}
      detailTo={`/containers/${i.id}`}
      primaryAction={onDeploy ? { label: t('containers:deploy', 'Deploy'), icon: ArrowPathIcon, onClick: () => onDeploy(i.id) } : undefined}
      menuActions={onLogs ? [{ label: t('containers:logs', 'Logs'), icon: CommandLineIcon, onClick: () => onLogs(i) }] : undefined}
    />
  );
}
