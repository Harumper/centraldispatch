// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useTranslation, Trans } from 'react-i18next';
import { ArrowPathIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { settingsApi, traefikApi } from '../../services/api';
import type { AppSettings } from '../../types/models';
import { classifyTraefikImage, type TraefikImagePolicy } from '../../lib/traefikImagePolicy';
import { BTN_SECONDARY, INPUT_CLASS_FORM } from '../../lib/ui';
import SettingsSection from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';

interface TraefikVersion { tag: string; image: string }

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
  // Settings socle: unsaved while the field differs from what is stored (same save, same payload)
  const dirty = !!appSettings && image.trim() !== (appSettings.traefikImage || '');

  return (
    <SettingsSection title={t('settings:traefikImage.title')} testId="traefik-image"
      help={<Trans i18nKey="settings:traefikImage.description" values={{ image: defaultImage }} components={{ code: <code className="text-content-primary" /> }} />}>
      {policy && <p className="text-xs text-content-muted" data-testid="traefik-range">{t('settings:traefikImage.supportedRange', { min: policy.minVersion, below: `v${policy.belowMajor}` })}</p>}
      <FormGrid>
        <FormRow id="traefik-image-tag" label={t('settings:traefikImage.imageTag')}
          hint={<>{t('settings:traefikImage.effective')} <code className="text-content-secondary">{effective}</code></>}>
          <div className="flex flex-wrap gap-2">
            <input id="traefik-image-tag" type="text" value={image} onChange={(e) => setImage(e.target.value)} placeholder={defaultImage} className={`${INPUT_CLASS_FORM} font-mono flex-1 min-w-[12rem]`} />
            <button type="button" onClick={() => loadVersions.mutate()} disabled={loadVersions.isPending} className={`${BTN_SECONDARY} text-sm inline-flex items-center gap-2 whitespace-nowrap`}>
              <ArrowPathIcon className={`h-4 w-4 ${loadVersions.isPending ? 'animate-spin' : ''}`} />{t('settings:traefikImage.availableVersions')}
            </button>
          </div>
        </FormRow>
        {versions && (
          <FormRow id="traefik-image-version" label={t('settings:traefikImage.chooseVersion')}>
            <select id="traefik-image-version" value={image} onChange={(e) => setImage(e.target.value)} className={`${INPUT_CLASS_FORM} max-w-sm`}>
              <option value="">{t('settings:traefikImage.defaultOption', { image: defaultImage })}</option>
              {versions.map((v) => (<option key={v.tag} value={v.image}>{v.image}</option>))}
            </select>
          </FormRow>
        )}
      </FormGrid>
      {(verdict === 'custom' || verdict === 'outOfRange') && (
        <div role="alert" data-testid={`traefik-image-${verdict}`}
          className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${verdict === 'custom' ? 'border-warning-border bg-warning-bg text-warning' : 'border-danger-border bg-danger-bg text-danger'}`}>
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
          <span>{verdict === 'custom' ? t('settings:traefikImage.customWarning') : t('settings:traefikImage.outOfRange', { min: policy?.minVersion, below: `v${policy?.belowMajor}` })}</span>
        </div>
      )}
      <SaveBar dirty={dirty} pending={save.isPending} disabled={verdict === 'outOfRange'} onSave={() => save.mutate()} onReset={() => setImage(appSettings?.traefikImage || '')} />
    </SettingsSection>
  );
}
