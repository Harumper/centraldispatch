import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon, ArrowPathIcon, CommandLineIcon } from '@heroicons/react/24/outline';
import DataViewActions from '../../components/DataView/DataViewActions';
import DataViewIcon from '../../components/DataView/DataViewIcon';
import type { TraefikInstance } from '../../types/models';

const roleColors: Record<string, string> = {
  MASTER: 'bg-purple-500/20 text-purple-300',
  DISPATCHER: 'bg-blue-500/20 text-blue-300',
};

interface Props {
  instance: TraefikInstance;
  onDeploy?: (id: string) => void;
  onLogs?: (instance: TraefikInstance) => void;
}

export default function InstanceListItem({ instance: i, onDeploy, onLogs }: Props) {
  const { t } = useTranslation(['containers']);
  const navigate = useNavigate();
  const isRunning = i.status === 'RUNNING';

  return (
    <div
      onClick={() => navigate(`/containers/${i.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${
        isRunning ? 'border-green-500/30' : 'border-border'
      }`}
    >
      <DataViewIcon
        icon={ServerStackIcon}
        color={i.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'}
        bg={i.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'}
      />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-content-primary truncate">{i.name}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${roleColors[i.role] ?? 'bg-gray-500/20 text-gray-300'}`}>{i.role}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${isRunning ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
            {i.status}
          </span>
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          {i.description && <span className="truncate">{i.description}</span>}
          {i.role === 'MASTER' && (
            <>
              <span>HTTP:{i.httpPort}</span>
              <span>HTTPS:{i.httpsPort}</span>
            </>
          )}
          {i.containerName && <span className="font-mono">{i.containerName}</span>}
          <span>{i.domains?.length || 0} domains</span>
        </div>
      </div>

      <DataViewActions
        detailTo={`/containers/${i.id}`}
        primaryAction={onDeploy ? {
          label: t('containers:deploy', 'Deploy'),
          icon: ArrowPathIcon,
          onClick: () => onDeploy(i.id),
        } : undefined}
        menuActions={onLogs ? [{
          label: t('containers:logs', 'Logs'),
          icon: CommandLineIcon,
          onClick: () => onLogs(i),
        }] : undefined}
      />
    </div>
  );
}
