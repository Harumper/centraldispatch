import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon, ArrowPathIcon, CommandLineIcon } from '@heroicons/react/24/outline';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import type { TraefikInstance } from '../../types/models';

interface Props { instance: TraefikInstance; onDeploy?: (id: string) => void; onLogs?: (i: TraefikInstance) => void }

const roleColors: Record<string, string> = { MASTER: 'bg-purple-500/20 text-purple-300', DISPATCHER: 'bg-blue-500/20 text-blue-300' };

export default function InstanceListItem({ instance: i, onDeploy, onLogs }: Props) {
  const { t } = useTranslation(['containers']);
  const navigate = useNavigate();
  const isRunning = i.status === 'RUNNING';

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
      iconColor={i.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'}
      iconBg={i.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'}
      borderColor={isRunning ? 'border-green-500/30' : 'border-border'}
      title={i.name}
      badges={[
        { label: i.role, className: roleColors[i.role] ?? 'bg-gray-500/20 text-gray-300' },
        { label: i.status, className: isRunning ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300' },
      ]}
      meta={meta}
      detailTo={`/containers/${i.id}`}
      primaryAction={onDeploy ? { label: t('containers:deploy', 'Deploy'), icon: ArrowPathIcon, onClick: () => onDeploy(i.id) } : undefined}
      menuActions={onLogs ? [{ label: t('containers:logs', 'Logs'), icon: CommandLineIcon, onClick: () => onLogs(i) }] : undefined}
    />
  );
}
