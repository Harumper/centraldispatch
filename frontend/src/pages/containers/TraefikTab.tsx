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
      <div className="text-center py-16 bg-surface-secondary rounded-xl border border-border">
        <ServerStackIcon className="h-16 w-16 text-content-muted mx-auto mb-4" />
        <h3 className="text-lg font-medium text-content-primary mb-2">{t('containers:noInstances')}</h3>
        <p className="text-content-secondary mb-6">Get started by creating your first instance</p>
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
    <div className={`bg-surface-secondary rounded-xl border transition-colors ${
      instance.status === 'RUNNING' ? 'border-green-500/30' : 'border-border'
    }`}>
      {/* Card Header */}
      <div className="p-5 border-b border-border/50">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className={`p-3 rounded-xl ${instance.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'}`}>
              <ServerStackIcon className={`h-7 w-7 ${instance.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'}`} />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h3 className="text-lg font-semibold text-content-primary">{instance.name}</h3>
                <RoleBadge role={instance.role} />
                <StatusBadge status={instance.status} />
              </div>
              {instance.description && <p className="text-content-secondary text-sm">{instance.description}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate(`/containers/${instance.id}`)}
              className="flex items-center gap-2 px-3 py-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary transition-colors"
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
            <div className="bg-surface-tertiary rounded-lg p-3">
              <div className="text-xs text-content-muted mb-1">Ports</div>
              <div className="text-sm text-content-secondary font-mono">
                HTTP: {instance.httpPort} | HTTPS: {instance.httpsPort}
                {instance.dashboardPort && ` | Dashboard: ${instance.dashboardPort}`}
              </div>
            </div>
          )}
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">{t('containers:config.domains')}</div>
            <div className="text-sm text-content-secondary">{instance.domains?.length || 0} assigned</div>
          </div>
          {instance.dockerEnabled && (
            <div className="bg-surface-tertiary rounded-lg p-3">
              <div className="text-xs text-content-muted mb-1">{t('containers:config.dockerNetwork')}</div>
              <div className="text-sm text-blue-300">{instance.dockerNetwork || 'default'}</div>
            </div>
          )}
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">{t('containers:config.container')}</div>
            <div className="text-sm text-content-secondary font-mono truncate">{instance.containerName}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
