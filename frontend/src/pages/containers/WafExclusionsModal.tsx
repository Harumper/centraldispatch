import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import {
  PlusIcon,
  XMarkIcon,
  TrashIcon,
  ShieldCheckIcon,
  ShieldExclamationIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  CheckCircleIcon,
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

interface WafExclusionsModalProps {
  instance: TraefikInstance;
  onClose: () => void;
}

export default function WafExclusionsModal({ instance, onClose }: WafExclusionsModalProps) {
  const queryClient = useQueryClient();
  const [exclusions, setExclusions] = useState<WafExclusion[]>([]);
  const [exclusionPresets, setExclusionPresets] = useState<WafExclusionPreset[]>([]);
  const [newExclusion, setNewExclusion] = useState<NewExclusionForm>({ path: '', ruleIds: '', description: '' });
  const [loaded, setLoaded] = useState<boolean>(false);

  if (!loaded) {
    setLoaded(true);
    Promise.all([
      traefikApi.getWafExclusions(instance.id),
      traefikApi.getWafExclusionPresets()
    ]).then(([exclusionsRes, presetsRes]) => {
      setExclusions(exclusionsRes.data.exclusions || []);
      setExclusionPresets(presetsRes.data || []);
    }).catch(() => {
      toast.error('Failed to load exclusions');
      setExclusions([]);
    });
  }

  const updateExclusionsMutation = useMutation({
    mutationFn: ({ id, exclusions: excl }: { id: string; exclusions: WafExclusion[] }) =>
      traefikApi.updateWafExclusions(id, excl),
    onSuccess: () => {
      toast.success('Exclusions updated');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      onClose();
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
    const exists = exclusions.some(e => e.path === preset.exclusion.path);
    if (exists) { toast.error('This path already has an exclusion'); return; }
    setExclusions([...exclusions, preset.exclusion]);
    toast.success(`Added ${preset.name} preset`);
  };

  const saveExclusions = (): void => {
    updateExclusionsMutation.mutate({ id: instance.id, exclusions });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-xl w-full max-w-3xl border border-gray-700 max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-700 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-white flex items-center gap-2">
              <ShieldExclamationIcon className="h-6 w-6 text-amber-400" />
              WAF Exclusions
            </h2>
            <p className="text-sm text-gray-400 mt-1">{instance.wafContainerName} - {instance.name}</p>
          </div>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Info banner */}
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <ExclamationTriangleIcon className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-gray-300">
                <p>Rule exclusions allow specific ModSecurity rules to be bypassed for certain URL paths. Use this to fix false positives (like OAuth callbacks) without disabling protection entirely.</p>
                <p className="mt-2 text-gray-400">Changes require WAF redeployment to take effect.</p>
              </div>
            </div>
          </div>

          {/* Presets */}
          {exclusionPresets.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-gray-400 mb-3">Quick Add Presets</h3>
              <div className="flex flex-wrap gap-2">
                {exclusionPresets.map((preset) => (
                  <button key={preset.id} onClick={() => applyPreset(preset)}
                    className="flex items-center gap-2 px-3 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-sm" title={preset.description}>
                    <PlusIcon className="h-4 w-4 text-gray-400" />
                    <span className="text-white">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Current Exclusions */}
          <div>
            <h3 className="text-sm font-medium text-gray-400 mb-3">Active Exclusions ({exclusions.length})</h3>
            {exclusions.length === 0 ? (
              <div className="text-center py-8 bg-gray-900/50 rounded-lg">
                <ShieldCheckIcon className="h-10 w-10 text-gray-600 mx-auto mb-2" />
                <p className="text-gray-400">No exclusions configured</p>
                <p className="text-gray-500 text-sm mt-1">All OWASP CRS rules are active</p>
              </div>
            ) : (
              <div className="space-y-2">
                {exclusions.map((exclusion, index) => (
                  <div key={index} className="flex items-start justify-between p-4 bg-gray-900/50 rounded-lg">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-white font-mono text-sm">{exclusion.path}</span>
                      </div>
                      <p className="text-gray-400 text-xs mb-2">{exclusion.description}</p>
                      <div className="flex flex-wrap gap-1">
                        {exclusion.ruleIds.map((ruleId) => (
                          <span key={ruleId} className="text-xs px-2 py-0.5 bg-red-500/20 text-red-300 rounded font-mono">{ruleId}</span>
                        ))}
                      </div>
                    </div>
                    <button onClick={() => removeExclusion(index)} className="p-1 text-red-400 hover:text-red-300 ml-4" title="Remove exclusion">
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add Custom Exclusion */}
          <div className="border-t border-gray-700 pt-6">
            <h3 className="text-sm font-medium text-gray-400 mb-3">Add Custom Exclusion</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">URL Path</label>
                <input type="text" value={newExclusion.path}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewExclusion({ ...newExclusion, path: e.target.value })}
                  placeholder="/oauth/, /api/webhook"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Rule IDs (comma-separated)</label>
                <input type="text" value={newExclusion.ruleIds}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewExclusion({ ...newExclusion, ruleIds: e.target.value })}
                  placeholder="930120, 931130, 942200"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Description</label>
                <input type="text" value={newExclusion.description}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewExclusion({ ...newExclusion, description: e.target.value })}
                  placeholder="OAuth callback"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm" />
              </div>
            </div>
            <button onClick={addExclusion}
              className="mt-3 flex items-center gap-2 px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white text-sm">
              <PlusIcon className="h-4 w-4" />Add Exclusion
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-gray-700 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-gray-400 hover:text-white">Cancel</button>
          <button onClick={saveExclusions} disabled={updateExclusionsMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 text-white disabled:opacity-50">
            {updateExclusionsMutation.isPending ? (
              <><ArrowPathIcon className="h-4 w-4 animate-spin" />Saving...</>
            ) : (
              <><CheckCircleIcon className="h-4 w-4" />Save &amp; Redeploy WAF</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
