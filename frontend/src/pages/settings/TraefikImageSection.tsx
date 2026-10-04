// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useTranslation, Trans } from 'react-i18next';
import { ArrowPathIcon, CubeIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { settingsApi, traefikApi } from '../../services/api';
import type { AppSettings } from '../../types/models';
import { classifyTraefikImage, type TraefikImagePolicy } from '../../lib/traefikImagePolicy';

interface TraefikVersion { tag: string; image: string }

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

export default function TraefikImageSection() {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const [image, setImage] = useState('');
  const [versions, setVersions] = useState<TraefikVersion[] | null>(null);

  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((res) => res.data),
  });

  // The default and the supported range come from the server (single source: traefikVersionPolicy).
  const { data: policy } = useQuery<TraefikImagePolicy>({
    queryKey: ['traefik-image-policy'],
    queryFn: () => traefikApi.getTraefikImagePolicy().then((res) => res.data),
    staleTime: Infinity,
  });
  const defaultImage = policy?.defaultImage ?? '…';
  const verdict = policy ? classifyTraefikImage(image, policy) : 'default';

  useEffect(() => {
    if (appSettings) setImage(appSettings.traefikImage || '');
  }, [appSettings]);

  const loadVersions = useMutation({
    mutationFn: () => traefikApi.getAvailableVersions().then((res) => res.data as TraefikVersion[]),
    onSuccess: (data) => {
      setVersions(data);
      toast.success(t('settings:traefikImage.versionsFound', { count: data.length }));
    },
    onError: () => toast.error(t('settings:traefikImage.versionsFailed')),
  });

  const save = useMutation({
    mutationFn: () => settingsApi.updateSettings({ traefikImage: image.trim() || null }),
    onSuccess: () => {
      toast.success(t('settings:traefikImage.saved'));
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('common:errors.saveFailed')),
  });

  const effective = image.trim() || defaultImage;

  return (
    <div>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
        <CubeIcon className="h-4 w-4" /> {t('settings:traefikImage.title')}
      </h3>
      <div className="bg-surface-secondary border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs text-content-muted">
          <Trans i18nKey="settings:traefikImage.description" values={{ image: defaultImage }}
            components={{ code: <code className="text-content-secondary" /> }} />
        </p>
        {policy && (
          <p className="text-xs text-content-muted" data-testid="traefik-range">
            {t('settings:traefikImage.supportedRange', { min: policy.minVersion, below: `v${policy.belowMajor}` })}
          </p>
        )}

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="block text-xs text-content-secondary mb-1">{t('settings:traefikImage.imageTag')}</label>
            <input
              type="text" value={image} onChange={(e) => setImage(e.target.value)}
              placeholder={defaultImage} className={inputClass}
            />
          </div>
          <button
            type="button" onClick={() => loadVersions.mutate()} disabled={loadVersions.isPending}
            className="px-4 py-2 bg-surface-tertiary border border-border rounded-lg hover:bg-surface-tertiary/80 transition-colors text-content-secondary flex items-center gap-2 whitespace-nowrap"
          >
            <ArrowPathIcon className={`h-4 w-4 ${loadVersions.isPending ? 'animate-spin' : ''}`} />
            {t('settings:traefikImage.availableVersions')}
          </button>
        </div>

        {versions && (
          <div>
            <label className="block text-xs text-content-secondary mb-1">{t('settings:traefikImage.chooseVersion')}</label>
            <select value={image} onChange={(e) => setImage(e.target.value)} className={inputClass}>
              <option value="">{t('settings:traefikImage.defaultOption', { image: defaultImage })}</option>
              {versions.map((v) => (
                <option key={v.tag} value={v.image}>{v.image}</option>
              ))}
            </select>
          </div>
        )}

        {(verdict === 'custom' || verdict === 'outOfRange') && (
          <div role="alert" data-testid={`traefik-image-${verdict}`}
            className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${verdict === 'custom' ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-red-500/40 bg-red-500/10 text-red-300'}`}>
            <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
            <span>{verdict === 'custom' ? t('settings:traefikImage.customWarning') : t('settings:traefikImage.outOfRange', { min: policy?.minVersion, below: `v${policy?.belowMajor}` })}</span>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-content-muted">{t('settings:traefikImage.effective')} <code className="text-content-secondary">{effective}</code></span>
          <button
            type="button" onClick={() => save.mutate()} disabled={save.isPending || verdict === 'outOfRange'}
            className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50"
          >
            {save.isPending ? t('common:saving') : t('common:save')}
          </button>
        </div>
      </div>
    </div>
  );
}
