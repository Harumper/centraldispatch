import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import { getWafModeColor } from './StatusBadge';
import { useWafStatus } from '../../hooks/useWafStatus';
import WafStatusBadge from './WafStatusBadge';
import WafExclusionsPanel from './WafExclusionsPanel';
import {
  ShieldCheckIcon,
  XCircleIcon,
  DocumentTextIcon,
  TrashIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types';
import type { AxiosError } from 'axios';

interface WafSectionProps {
  instance: TraefikInstance;
  onRefresh: () => void;
}

export default function WafSection({ instance, onRefresh }: WafSectionProps) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const { t } = useTranslation(['containers', 'common']);

  // C3: real runtime state (docker inspect server-side) — the old badge derived
  // from wafContainerName presence showed a crashed WAF as "Running".
  // Debt: "deployed but route not flipped" (masterRoutingApplied) is not exposed
  // by getWafStatus and is lost on refresh — post-v1 backend nice-to-have.
  const statusQuery = useWafStatus(instance.id, instance.wafEnabled);
  const runtimeStatus = statusQuery.data?.status;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    queryClient.invalidateQueries({ queryKey: ['waf-status', instance.id] });
    onRefresh();
  };

  const deployWafMutation = useMutation({
    mutationFn: () => traefikApi.deployWaf(instance.id),
    onSuccess: () => { toast.success('WAF deployed successfully'); invalidateAll(); },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to deploy WAF');
      invalidateAll(); // a 502 (route not flipped) still leaves a running container
    },
  });

  const undeployWafMutation = useMutation({
    mutationFn: () => traefikApi.undeployWaf(instance.id),
    onSuccess: () => { toast.success('WAF removed successfully'); invalidateAll(); },
    onError: (error: AxiosError<{ error?: string }>) =>
      toast.error(error.response?.data?.error || 'Failed to remove WAF'),
  });

  const redeployWafMutation = useMutation({
    mutationFn: () => traefikApi.redeployWaf(instance.id),
    onSuccess: () => { toast.success('WAF redeployed'); invalidateAll(); },
    onError: (error: AxiosError<{ error?: string }>) =>
      toast.error(error.response?.data?.error || 'Failed to redeploy WAF'),
  });

  const isWafDeployed = !!instance.wafContainerName;
  const needsRedeploy = runtimeStatus === 'STOPPED' || runtimeStatus === 'NOT_FOUND';
  const levelMap: Record<string, { label: string; color: string; desc: string }> = {
    LOW: { label: 'Level 1 - Low', color: 'text-green-400', desc: 'Minimal false positives' },
    MEDIUM: { label: 'Level 2 - Medium', color: 'text-blue-400', desc: 'Balanced protection' },
    HIGH: { label: 'Level 3 - High', color: 'text-orange-400', desc: 'Aggressive filtering' },
    PARANOID: { label: 'Level 4 - Paranoid', color: 'text-red-400', desc: 'Maximum security' },
  };
  const level = levelMap[instance.wafLevel] || levelMap.LOW;
  // C3: real dispatcher HTTP entrypoint port (mirrors backend deploy since
  // f6ee4cf3) — never a hardcoded :80. Card hidden when entryPoints are absent.
  const httpEntryPoint = instance.entryPoints?.find(ep => ep.routingMode === 'HTTP');

  const handleRemoveWaf = async () => {
    if (await confirm({ title: 'Remove WAF Container', message: 'Remove this WAF container? Traffic will go directly to the dispatcher without filtering.', confirmLabel: 'Remove', variant: 'warning' })) {
      undeployWafMutation.mutate();
    }
  };

  return (
    <div className="bg-surface-secondary rounded-xl border border-border overflow-hidden">
      {/* WAF Status Header */}
      <div className="p-6 border-b border-border/50">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-amber-500/20">
              <ShieldCheckIcon className="h-7 w-7 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h3 className="text-lg font-semibold text-content-primary">Web Application Firewall</h3>
                <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={runtimeStatus} />
              </div>
              <p className="text-sm text-content-secondary">
                {isWafDeployed
                  ? <>Container: <span className="text-content-primary font-medium">{instance.wafContainerName}</span></>
                  : 'NGINX + ModSecurity v3 + OWASP CRS protection'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isWafDeployed && needsRedeploy && (
              <button onClick={() => redeployWafMutation.mutate()} disabled={redeployWafMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white disabled:opacity-50">
                <ArrowPathIcon className={`h-4 w-4 ${redeployWafMutation.isPending ? 'animate-spin' : ''}`} />
                <span className="text-sm font-medium">{t('containers:redeploy')}</span>
              </button>
            )}
            {isWafDeployed ? (
              <button onClick={handleRemoveWaf} disabled={undeployWafMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors disabled:opacity-50">
                <TrashIcon className="h-4 w-4" /><span className="text-sm font-medium">Remove WAF</span>
              </button>
            ) : (
              <button onClick={() => deployWafMutation.mutate()} disabled={deployWafMutation.isPending}
                className="flex items-center gap-2 px-3 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white disabled:opacity-50">
                <ShieldCheckIcon className="h-4 w-4" />
                <span className="text-sm font-medium">{deployWafMutation.isPending ? 'Deploying...' : 'Deploy WAF'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Config Grid */}
      <div className="p-6 border-b border-border/50">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">Mode</div>
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-sm font-medium ${getWafModeColor(instance.wafMode)}`}>
              {instance.wafMode === 'BLOCK' ? <><XCircleIcon className="h-3.5 w-3.5" />Block</> : <><DocumentTextIcon className="h-3.5 w-3.5" />Detect</>}
            </span>
            <p className="text-xs text-content-muted mt-1">
              {instance.wafMode === 'BLOCK' ? 'Malicious requests are blocked' : 'Attacks logged but allowed'}
            </p>
          </div>
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">Paranoia Level</div>
            <span className={`text-sm font-medium ${level.color}`}>{level.label}</span>
            <p className="text-xs text-content-muted mt-1">{level.desc}</p>
          </div>
          {statusQuery.data?.network && (
            <div className="bg-surface-tertiary rounded-lg p-3">
              <div className="text-xs text-content-muted mb-1">Network</div>
              {/* C3: the ACTUAL network from docker inspect (getWafStatus) — same
                  source as the badge; the vestigial dockerNetwork field is gone. */}
              <div className="text-sm text-content-secondary font-mono">{statusQuery.data.network}</div>
              <p className="text-xs text-content-muted mt-1">Control network</p>
            </div>
          )}
          {httpEntryPoint && (
            <div className="bg-surface-tertiary rounded-lg p-3">
              <div className="text-xs text-content-muted mb-1">Backend</div>
              <div className="text-sm text-content-secondary font-mono truncate">{instance.containerName}:{httpEntryPoint.port}</div>
              <p className="text-xs text-content-muted mt-1">Proxied to dispatcher</p>
            </div>
          )}
        </div>
      </div>

      {/* Exclusions */}
      {isWafDeployed && <WafExclusionsPanel instance={instance} onRefresh={onRefresh} />}
    </div>
  );
}
