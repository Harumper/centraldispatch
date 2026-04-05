import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TraefikInstance } from '../../types/models';
import { StatusBadge, RoleBadge, ActionMenu } from './StatusBadge';
import { ServerStackIcon, PencilIcon } from '@heroicons/react/24/outline';

type ActionKey = 'logs' | 'config' | 'deploy' | 'update' | 'delete';

interface TraefikTabProps {
  instances: TraefikInstance[];
  onAction: (instance: TraefikInstance, action: ActionKey) => void;
}

export default function TraefikTab({ instances, onAction }: TraefikTabProps) {
  const { t } = useTranslation(['containers', 'common']);

  if (instances.length === 0) {
    return (
      <div className="text-center py-16 bg-gray-800 rounded-xl border border-gray-700">
        <ServerStackIcon className="h-16 w-16 text-gray-600 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-white mb-2">{t('containers:noInstances')}</h3>
        <p className="text-gray-400 mb-6">Get started by creating your first instance</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {instances.map((instance) => (
        <InstanceCard key={instance.id} instance={instance} onAction={onAction} />
      ))}
    </div>
  );
}

// --- InstanceCard ---

function InstanceCard({ instance, onAction }: {
  instance: TraefikInstance;
  onAction: (instance: TraefikInstance, action: ActionKey) => void;
}) {
  const { t } = useTranslation(['containers', 'common']);
  const navigate = useNavigate();

  return (
    <div className={`bg-gray-800 rounded-xl border transition-colors ${
      instance.status === 'RUNNING' ? 'border-green-500/30' : 'border-gray-700'
    }`}>
      {/* Card Header */}
      <div className="p-5 border-b border-gray-700/50">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className={`p-3 rounded-xl ${instance.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'}`}>
              <ServerStackIcon className={`h-7 w-7 ${instance.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'}`} />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h3 className="text-lg font-semibold text-white">{instance.name}</h3>
                <RoleBadge role={instance.role} />
                <StatusBadge status={instance.status} />
              </div>
              {instance.description && <p className="text-gray-400 text-sm">{instance.description}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate(`/containers/${instance.id}`)}
              className="flex items-center gap-2 px-3 py-2 bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 transition-colors"
              title="View details"
            >
              <PencilIcon className="h-4 w-4" />
              <span className="text-sm font-medium">{t('common:details')}</span>
            </button>
            <ActionMenu instance={instance} onAction={(action) => onAction(instance, action)} isLoading={false} />
          </div>
        </div>
      </div>

      {/* Card Body - Info Grid */}
      <div className="p-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {instance.role === 'MASTER' && (
            <div className="bg-gray-900/50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">Ports</div>
              <div className="text-sm text-gray-300 font-mono">
                HTTP: {instance.httpPort} | HTTPS: {instance.httpsPort}
                {instance.dashboardPort && ` | Dashboard: ${instance.dashboardPort}`}
              </div>
            </div>
          )}
          <div className="bg-gray-900/50 rounded-lg p-3">
            <div className="text-xs text-gray-500 mb-1">{t('containers:config.domains')}</div>
            <div className="text-sm text-gray-300">{instance.domains?.length || 0} assigned</div>
          </div>
          {instance.dockerEnabled && (
            <div className="bg-gray-900/50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">{t('containers:config.dockerNetwork')}</div>
              <div className="text-sm text-blue-300">{instance.dockerNetwork || 'default'}</div>
            </div>
          )}
          <div className="bg-gray-900/50 rounded-lg p-3">
            <div className="text-xs text-gray-500 mb-1">{t('containers:config.container')}</div>
            <div className="text-sm text-gray-300 font-mono truncate">{instance.containerName}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
