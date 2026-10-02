// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import {
  ShieldCheckIcon,
  ShieldExclamationIcon,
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
  target: string;
  description: string;
}

interface WafExclusionsPanelProps {
  instance: TraefikInstance;
  onRefresh: () => void;
  /** C6: lets a container (drawer) confirm before discarding unsaved edits. */
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * CRS rule-exclusions editor (presets + custom, save & redeploy) — the
 * Exclusions tab of the /waf/:id page, the single WAF edit surface.
 */
export default function WafExclusionsPanel({ instance, onRefresh, onDirtyChange }: WafExclusionsPanelProps) {
  const queryClient = useQueryClient();
  const [exclusions, setExclusions] = useState<WafExclusion[]>([]);
  const [presets, setPresets] = useState<WafExclusionPreset[]>([]);
  const [newExclusion, setNewExclusion] = useState<NewExclusionForm>({ path: '', ruleIds: '', target: '', description: '' });
  const [loaded, setLoaded] = useState(false);
  // Snapshot of the last loaded/saved state — edits diverging from it are "unsaved".
  const [savedSnapshot, setSavedSnapshot] = useState('[]');

  useEffect(() => {
    if (!instance.wafEnabled || loaded) return;
    setLoaded(true);
    Promise.all([
      traefikApi.getWafExclusions(instance.id),
      traefikApi.getWafExclusionPresets(),
    ]).then(([exclusionsRes, presetsRes]) => {
      const initial = exclusionsRes.data.exclusions || [];
      setExclusions(initial);
      setSavedSnapshot(JSON.stringify(initial));
      setPresets(presetsRes.data || []);
    }).catch(() => {
      toast.error('Failed to load WAF exclusions');
    });
  }, [instance.id, instance.wafEnabled, loaded]);

  const isDirty = JSON.stringify(exclusions) !== savedSnapshot
    || !!(newExclusion.path || newExclusion.ruleIds || newExclusion.target || newExclusion.description);
  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);

  const updateExclusionsMutation = useMutation({
    mutationFn: (excl: WafExclusion[]) => traefikApi.updateWafExclusions(instance.id, excl),
    onSuccess: (_res, excl) => {
      toast.success('Exclusions saved and WAF redeployed');
      setSavedSnapshot(JSON.stringify(excl));
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      queryClient.invalidateQueries({ queryKey: ['waf-status', instance.id] });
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
    const target = newExclusion.target.trim();
    if (target && !/^[A-Z_]+(:[A-Za-z0-9_.-]+)?$/.test(target)) {
      toast.error('Target must be COLLECTION or COLLECTION:name (e.g. ARGS:code)');
      return;
    }
    setExclusions([...exclusions, {
      path: newExclusion.path,
      ruleIds: ruleIds.map(String),
      description: newExclusion.description || `Custom exclusion for ${newExclusion.path}`,
      ...(target ? { target } : {}),
    }]);
    setNewExclusion({ path: '', ruleIds: '', target: '', description: '' });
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

  return (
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
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-content-primary font-mono text-sm">{excl.path}</span>
                  {excl.target ? (
                    <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300 font-mono" title="Surgical: rule kept for every other parameter">
                      🎯 {excl.target}
                    </span>
                  ) : (
                    <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300" title="Whole rule disabled on this path">
                      whole rule
                    </span>
                  )}
                </div>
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(['path', 'ruleIds', 'target', 'description'] as const).map((field) => (
            <input key={field} type="text" value={newExclusion[field]}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewExclusion({ ...newExclusion, [field]: e.target.value })}
              placeholder={{
                path: 'URL Path (e.g. /oauth/)',
                ruleIds: 'Rule IDs (e.g. 930120, 931130)',
                target: 'Target param (optional, e.g. ARGS:code)',
                description: 'Description',
              }[field]}
              className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
          ))}
        </div>
        <p className="text-xs text-content-muted mt-1.5">
          <span className="text-green-300">Targeted</span> (e.g. <span className="font-mono">ARGS:code</span>) disables the rule for that one parameter only — safer.
          Leave the target empty to disable the whole rule on this path.
        </p>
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
  );
}
