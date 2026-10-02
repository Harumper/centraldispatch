// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * FEAT-CUSTOMCFG-UI — admin-only editor for the Master's raw Traefik dynamic
 * config (custom.yml), merged with the generated config. Backend endpoint
 * PATCH /traefik/instances/:id/custom-config is gated by traefik:admin; this
 * component is only rendered for a MASTER instance when the user holds that
 * permission (double guard — the UI is never the only barrier).
 */
import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CodeBracketIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../../services/api';
import type { AxiosError } from 'axios';

interface Props {
  instanceId: string;
  initialValue: string;
}

interface Override {
  type: 'router' | 'service' | 'middleware';
  protocol: string;
  name: string;
  source: string;
}

export default function InstanceAdvancedConfig({ instanceId, initialValue }: Props) {
  const { t } = useTranslation(['containers']);
  const queryClient = useQueryClient();
  const [value, setValue] = useState<string>(initialValue ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Override[]>([]);

  // Live dry-run: debounced, best-effort. Surfaces (non-blocking) which generated
  // entries the current draft would override — same backend detector as on apply.
  useEffect(() => {
    const raw = value.trim();
    if (!raw) { setOverrides([]); return; }
    const handle = setTimeout(async () => {
      try {
        const res = await traefikApi.validateCustomConfig(instanceId, raw);
        setOverrides(res.data?.ok ? (res.data.warnings ?? []) : []);
      } catch {
        /* dry-run is advisory only — ignore transient failures */
      }
    }, 500);
    return () => clearTimeout(handle);
  }, [value, instanceId]);

  const mutation = useMutation({
    // Empty/whitespace clears the custom config (send null).
    mutationFn: (yaml: string) => traefikApi.updateCustomConfig(instanceId, yaml.trim() ? yaml : null),
    onSuccess: (res) => {
      setValidationError(null);
      const warnings: Override[] = res.data?.warnings ?? [];
      setOverrides(warnings);
      if (warnings.length > 0) {
        toast.success(t('containers:advancedYaml.savedWithOverrides', { count: warnings.length }));
      } else {
        toast.success(t('containers:advancedYaml.saved'));
      }
      queryClient.invalidateQueries({ queryKey: ['traefik-instance', instanceId] });
    },
    onError: (err: AxiosError<{ error?: string; code?: string }>) => {
      const data = err.response?.data;
      // 400 = validation failure (CUSTOM_CONFIG_INVALID) → show inline, in red.
      if (err.response?.status === 400) {
        setValidationError(data?.error || t('containers:advancedYaml.invalid'));
      } else {
        toast.error(data?.error || t('containers:advancedYaml.saveFailed'));
      }
    },
  });

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <CodeBracketIcon className="h-5 w-5 text-primary-400" />
        <h3 className="text-content-primary font-medium">{t('containers:advancedYaml.title')}</h3>
      </div>
      <p className="text-xs text-content-muted mb-4">{t('containers:advancedYaml.description')}</p>

      <textarea
        value={value}
        onChange={(e) => { setValue(e.target.value); if (validationError) setValidationError(null); }}
        spellCheck={false}
        rows={18}
        placeholder={t('containers:advancedYaml.placeholder')}
        className="w-full px-4 py-3 bg-surface-tertiary border border-border rounded-lg text-content-primary font-mono text-sm focus:outline-none focus:border-primary-500 resize-y"
      />

      {validationError && (
        <p className="mt-2 text-sm text-red-400 whitespace-pre-wrap">{validationError}</p>
      )}

      {overrides.length > 0 && (
        <div className="mt-3 p-3 rounded-lg border border-amber-500/40 bg-amber-500/10">
          <p className="text-sm font-medium text-amber-300">{t('containers:advancedYaml.overrideTitle')}</p>
          <ul className="mt-1 space-y-0.5">
            {overrides.map((o, i) => (
              <li key={`${o.type}-${o.name}-${i}`} className="text-xs text-amber-200/90">
                {t('containers:advancedYaml.overrideLine', { type: t(`containers:advancedYaml.entryType.${o.type}`), name: o.name })}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-amber-200/70">{t('containers:advancedYaml.overrideHint')}</p>
        </div>
      )}

      <p className="mt-2 text-xs text-content-muted">{t('containers:advancedYaml.hint')}</p>

      <div className="flex justify-end mt-4">
        <button
          onClick={() => mutation.mutate(value)}
          disabled={mutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors"
        >
          <CodeBracketIcon className={`h-4 w-4 ${mutation.isPending ? 'animate-pulse' : ''}`} />
          {mutation.isPending ? t('containers:advancedYaml.saving') : t('containers:advancedYaml.save')}
        </button>
      </div>
    </div>
  );
}
