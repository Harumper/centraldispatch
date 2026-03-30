import type { TraefikInstance } from '../../types/models';
import { StatusBadge, RoleBadge, ActionMenu, getWafModeColor } from './StatusBadge';
import { useConfirm } from '../../components/ConfirmModal';
import {
  PlayIcon,
  StopIcon,
  CogIcon,
  ArrowPathIcon,
  ServerStackIcon,
} from '@heroicons/react/24/outline';

type ActionKey = 'logs' | 'config' | 'generate' | 'entrypoints' | 'update' | 'edit' | 'delete';

interface TraefikTabProps {
  instances: TraefikInstance[];
  onShowModal: () => void;
  onAction: (instance: TraefikInstance, action: ActionKey) => void;
  isAnyLoading: boolean;
  deployMutation: any;
  startMutation: any;
  stopMutation: any;
  deployWafMutation: any;
  undeployWafMutation: any;
}

export default function TraefikTab({
  instances, onShowModal, onAction, isAnyLoading,
  deployMutation, startMutation, stopMutation, deployWafMutation, undeployWafMutation,
}: TraefikTabProps) {
  if (instances.length === 0) {
    return (
      <div className="text-center py-16 bg-gray-800 rounded-xl border border-gray-700">
        <ServerStackIcon className="h-16 w-16 text-gray-600 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-white mb-2">No Traefik instances</h3>
        <p className="text-gray-400 mb-6">Get started by creating your first instance</p>
        <button onClick={onShowModal} className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white">
          Create Instance
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {instances.map((instance) => (
        <InstanceCard
          key={instance.id}
          instance={instance}
          onAction={onAction}
          isAnyLoading={isAnyLoading}
          deployMutation={deployMutation}
          startMutation={startMutation}
          stopMutation={stopMutation}
          deployWafMutation={deployWafMutation}
          undeployWafMutation={undeployWafMutation}
        />
      ))}
    </div>
  );
}

// --- InstanceCard ---

interface InstanceCardProps {
  instance: TraefikInstance;
  onAction: (instance: TraefikInstance, action: ActionKey) => void;
  isAnyLoading: boolean;
  deployMutation: any;
  startMutation: any;
  stopMutation: any;
  deployWafMutation: any;
  undeployWafMutation: any;
}

function InstanceCard({
  instance, onAction, isAnyLoading,
  deployMutation, startMutation, stopMutation, deployWafMutation, undeployWafMutation,
}: InstanceCardProps) {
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
            {instance.status === 'RUNNING' ? (
              <button onClick={() => stopMutation.mutate(instance.id)} disabled={stopMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors disabled:opacity-50">
                <StopIcon className={`h-4 w-4 ${stopMutation.isPending ? 'animate-pulse' : ''}`} />
                <span className="text-sm font-medium">Stop</span>
              </button>
            ) : instance.status === 'STOPPED' ? (
              <button onClick={() => startMutation.mutate(instance.id)} disabled={startMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 transition-colors disabled:opacity-50">
                <PlayIcon className={`h-4 w-4 ${startMutation.isPending ? 'animate-pulse' : ''}`} />
                <span className="text-sm font-medium">Start</span>
              </button>
            ) : (
              <button onClick={() => deployMutation.mutate(instance.id)} disabled={deployMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 transition-colors disabled:opacity-50">
                <CogIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} />
                <span className="text-sm font-medium">Deploy</span>
              </button>
            )}
            {instance.status !== 'PENDING' && (
              <button onClick={() => deployMutation.mutate(instance.id)} disabled={deployMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 transition-colors disabled:opacity-50"
                title="Redeploy with latest config">
                <ArrowPathIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} />
                <span className="text-sm font-medium">Redeploy</span>
              </button>
            )}
            <ActionMenu instance={instance} onAction={(action) => onAction(instance, action)} isLoading={isAnyLoading} />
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
            <div className="text-xs text-gray-500 mb-1">Domains</div>
            <div className="text-sm text-gray-300">{instance.domains?.length || 0} assigned</div>
          </div>
          {instance.dockerEnabled && (
            <div className="bg-gray-900/50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">Docker Provider</div>
              <div className="text-sm text-blue-300">{instance.dockerNetwork || 'default'}</div>
            </div>
          )}
          {instance.role === 'DISPATCHER' && instance.wafEnabled && (
            <WafStatusCell instance={instance} deployWafMutation={deployWafMutation} undeployWafMutation={undeployWafMutation} />
          )}
          <div className="bg-gray-900/50 rounded-lg p-3">
            <div className="text-xs text-gray-500 mb-1">Container</div>
            <div className="text-sm text-gray-300 font-mono truncate">{instance.containerName}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- WAF Status Cell ---

function WafStatusCell({ instance, deployWafMutation, undeployWafMutation }: {
  instance: TraefikInstance; deployWafMutation: any; undeployWafMutation: any;
}) {
  const confirm = useConfirm();
  return (
    <div className="bg-gray-900/50 rounded-lg p-3">
      <div className="text-xs text-gray-500 mb-1">WAF</div>
      <div className="flex items-center gap-2">
        {instance.wafContainerName ? (
          <>
            <span className="text-sm text-green-400">Active</span>
            <span className={`text-xs px-1.5 py-0.5 rounded ${getWafModeColor(instance.wafMode)}`}>
              {instance.wafMode}
            </span>
            <button
              onClick={async () => { if (await confirm({ title: 'Remove WAF', message: 'Remove WAF container?', confirmLabel: 'Remove', variant: 'warning' })) { undeployWafMutation.mutate(instance.id); } }}
              disabled={undeployWafMutation.isPending}
              className="ml-auto text-xs text-red-400 hover:text-red-300"
            >
              Remove
            </button>
          </>
        ) : (
          <>
            <span className="text-sm text-amber-400">Not deployed</span>
            <button
              onClick={() => deployWafMutation.mutate(instance.id)}
              disabled={deployWafMutation.isPending}
              className="ml-auto text-xs text-amber-400 hover:text-amber-300"
            >
              {deployWafMutation.isPending ? 'Deploying...' : 'Deploy WAF'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
