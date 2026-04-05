import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import { getWafModeColor } from './StatusBadge';
import {
  ShieldCheckIcon,
  ShieldExclamationIcon,
  XCircleIcon,
  DocumentTextIcon,
  TrashIcon,
  PlusIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance, WafExclusion } from '../../types';
import type { AxiosError } from 'axios';

interface WafExclusionPreset {
  id: string;
  name: string;
  description: string;
  exclusion: WafExclusion;
}

interface NewExclusionForm {
  path: string;
  ruleIds: string;
  description: string;
}

interface WafSectionProps {
  instance: TraefikInstance;
  onRefresh: () => void;
}

export default function WafSection({ instance, onRefresh }: WafSectionProps) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [exclusions, setExclusions] = useState<WafExclusion[]>([]);
  const [presets, setPresets] = useState<WafExclusionPreset[]>([]);
  const [newExclusion, setNewExclusion] = useState<NewExclusionForm>({ path: '', ruleIds: '', description: '' });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!instance.wafEnabled || loaded) return;
    setLoaded(true);
    Promise.all([
      traefikApi.getWafExclusions(instance.id),
      traefikApi.getWafExclusionPresets(),
    ]).then(([exclusionsRes, presetsRes]) => {
      setExclusions(exclusionsRes.data.exclusions || []);
      setPresets(presetsRes.data || []);
    }).catch(() => {
      toast.error('Failed to load WAF exclusions');
    });
  }, [instance.id, instance.wafEnabled, loaded]);

  const deployWafMutation = useMutation({
    mutationFn: () => traefikApi.deployWaf(instance.id),
    onSuccess: () => {
      toast.success('WAF deployed successfully');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      onRefresh();
    },
    onError: (error: AxiosError<{ error?: string }>) =>
      toast.error(error.response?.data?.error || 'Failed to deploy WAF'),
  });

  const undeployWafMutation = useMutation({
    mutationFn: () => traefikApi.undeployWaf(instance.id),
    onSuccess: () => {
      toast.success('WAF removed successfully');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      onRefresh();
    },
    onError: (error: AxiosError<{ error?: string }>) =>
      toast.error(error.response?.data?.error || 'Failed to remove WAF'),
  });

  const updateExclusionsMutation = useMutation({
    mutationFn: (excl: WafExclusion[]) => traefikApi.updateWafExclusions(instance.id, excl),
    onSuccess: () => {
      toast.success('Exclusions saved and WAF redeployed');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      onRefresh();
    },
    onError: (error: AxiosError<{ error?: string }>) =>
      toast.error(error.response?.data?.error || 'Failed to update exclusions'),
  });

  const addExclusion = (): void => {
    if (!newExclusion.path || !newExclusion.ruleIds) {
      toast.error('Path and rule IDs are required');
      return;
    }
    const ruleIds = newExclusion.ruleIds.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
    if (ruleIds.length === 0) { toast.error('Invalid rule IDs'); return; }
    setExclusions([...exclusions, {
      path: newExclusion.path,
      ruleIds: ruleIds.map(String),
      description: newExclusion.description || `Custom exclusion for ${newExclusion.path}`,
    }]);
    setNewExclusion({ path: '', ruleIds: '', description: '' });
  };

  const removeExclusion = (index: number): void => {
    setExclusions(exclusions.filter((_, i) => i !== index));
  };

  const applyPreset = (preset: WafExclusionPreset): void => {
    if (exclusions.some(e => e.path === preset.exclusion.path)) {
      toast.error('This path already has an exclusion');
      return;
    }
    setExclusions([...exclusions, preset.exclusion]);
    toast.success(`Added ${preset.name} preset`);
  };

  const isWafDeployed = !!instance.wafContainerName;
  const levelMap: Record<string, { label: string; color: string; desc: string }> = {
    LOW: { label: 'Level 1 - Low', color: 'text-green-400', desc: 'Minimal false positives' },
    MEDIUM: { label: 'Level 2 - Medium', color: 'text-blue-400', desc: 'Balanced protection' },
    HIGH: { label: 'Level 3 - High', color: 'text-orange-400', desc: 'Aggressive filtering' },
    PARANOID: { label: 'Level 4 - Paranoid', color: 'text-red-400', desc: 'Maximum security' },
  };
  const level = levelMap[instance.wafLevel] || levelMap.LOW;

  const handleRemoveWaf = async () => {
    if (await confirm({ title: 'Remove WAF Container', message: 'Remove this WAF container? Traffic will go directly to the dispatcher without filtering.', confirmLabel: 'Remove', variant: 'warning' })) {
      undeployWafMutation.mutate();
    }
  };

  const statusBadge = isWafDeployed
    ? <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400"><span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />Running</span>
    : <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-500/20 text-gray-400">Not deployed</span>;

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
                {statusBadge}
              </div>
              <p className="text-sm text-content-secondary">
                {isWafDeployed
                  ? <>Container: <span className="text-content-primary font-medium">{instance.wafContainerName}</span></>
                  : 'NGINX + ModSecurity v3 + OWASP CRS protection'}
              </p>
            </div>
          </div>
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
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">Network</div>
            <div className="text-sm text-content-secondary font-mono">{instance.dockerNetwork || 'traefik_network'}</div>
            <p className="text-xs text-content-muted mt-1">Docker network</p>
          </div>
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">Backend</div>
            <div className="text-sm text-content-secondary font-mono truncate">{instance.containerName}:80</div>
            <p className="text-xs text-content-muted mt-1">Proxied to dispatcher</p>
          </div>
        </div>
      </div>

      {/* Exclusions Section */}
      {isWafDeployed && (
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium text-content-secondary flex items-center gap-2">
              <ShieldExclamationIcon className="h-4 w-4 text-amber-400" />
              Rule Exclusions ({exclusions.length})
            </h4>
          </div>

          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 flex items-start gap-2">
            <ExclamationTriangleIcon className="h-4 w-4 text-blue-400 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-content-secondary">Rule exclusions bypass specific ModSecurity rules for certain URL paths. Use to fix false positives without disabling protection.</p>
          </div>
          {presets.length > 0 && (
            <div>
              <div className="text-xs text-content-muted mb-2">Quick Add Presets</div>
              <div className="flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <button key={preset.id} onClick={() => applyPreset(preset)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors text-sm" title={preset.description}>
                    <PlusIcon className="h-3.5 w-3.5 text-content-secondary" />
                    <span className="text-content-primary">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Current Exclusions List */}
          {exclusions.length > 0 ? (
            <div className="space-y-2">
              {exclusions.map((excl, i) => (
                <div key={i} className="flex items-start justify-between p-3 bg-surface-tertiary rounded-lg">
                  <div className="flex-1">
                    <span className="text-content-primary font-mono text-sm">{excl.path}</span>
                    {excl.description && <p className="text-content-secondary text-xs mt-1 mb-1.5">{excl.description}</p>}
                    <div className="flex flex-wrap gap-1 mt-1">
                      {excl.ruleIds.map((id) => (
                        <span key={id} className="text-xs px-2 py-0.5 bg-red-500/20 text-red-300 rounded font-mono">{id}</span>
                      ))}
                    </div>
                  </div>
                  <button onClick={() => removeExclusion(i)} className="p-1 text-red-400 hover:text-red-300 ml-3" title="Remove">
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6 bg-surface-tertiary rounded-lg">
              <ShieldCheckIcon className="h-8 w-8 text-content-muted mx-auto mb-2" />
              <p className="text-content-secondary text-sm">No exclusions configured</p>
            </div>
          )}

          {/* Add Custom Exclusion Form */}
          <div className="border-t border-border pt-4">
            <div className="text-xs text-content-muted mb-2">Add Custom Exclusion</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['path', 'ruleIds', 'description'] as const).map((field) => (
                <input key={field} type="text" value={newExclusion[field]}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewExclusion({ ...newExclusion, [field]: e.target.value })}
                  placeholder={{ path: 'URL Path (e.g. /oauth/)', ruleIds: 'Rule IDs (e.g. 930120, 931130)', description: 'Description' }[field]}
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
              ))}
            </div>
            <button onClick={addExclusion}
              className="mt-2 flex items-center gap-1.5 px-3 py-1.5 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors text-content-primary text-sm">
              <PlusIcon className="h-4 w-4" />Add Exclusion
            </button>
          </div>

          {/* Save & Redeploy */}
          <div className="flex justify-end pt-2">
            <button onClick={() => updateExclusionsMutation.mutate(exclusions)}
              disabled={updateExclusionsMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 text-white disabled:opacity-50 transition-colors">
              {updateExclusionsMutation.isPending ? (
                <><ArrowPathIcon className="h-4 w-4 animate-spin" />Saving...</>
              ) : (
                <><CheckCircleIcon className="h-4 w-4" />Save &amp; Redeploy WAF</>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
