// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TraefikInstance, InstanceVersionInfo } from '../../types/models';
import type { InstanceFormData } from './instanceFormTypes';
import WafFormFields from './WafFormFields';
import HostPortWarning from '../../components/HostPortWarning';
import useHostPortConflicts from '../../hooks/useHostPortConflicts';

interface ConfigSectionProps {
  instance: TraefikInstance;
  formData: InstanceFormData;
  setFormData: React.Dispatch<React.SetStateAction<InstanceFormData>>;
  isEditing: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  onSubmit: (e: FormEvent) => void;
  masterInstances: TraefikInstance[];
  isPending: boolean;
  /** Running image and real networks, from the container itself (GET …/version). */
  versionInfo?: InstanceVersionInfo;
  /** Derived from the container-update scan (pendingInstances), never recomputed here. */
  updateAvailable?: boolean;
}

const inputCls = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50';

function InfoField({ label, value, mono, title, badge }: { label: string; value: string; mono?: boolean; title?: string; badge?: { text: string; className: string } }) {
  return (
    <div className="p-4 bg-surface-tertiary rounded-lg">
      <p className="text-xs text-content-muted mb-1">{label}</p>
      <div className="flex items-center gap-2 flex-wrap">
        <p className={`text-content-primary text-base ${mono ? 'font-mono' : ''}`} title={title}>{value}</p>
        {badge && <span className={`text-xs px-2 py-0.5 rounded ${badge.className}`}>{badge.text}</span>}
      </div>
    </div>
  );
}

export default function ConfigSection({
  instance, formData, setFormData, isEditing, onStartEdit, onCancel, onSubmit, masterInstances, isPending, versionInfo, updateAvailable,
}: ConfigSectionProps) {
  const { t } = useTranslation(['containers', 'common']);
  // Its own container is excluded: keeping its current ports is never a conflict.
  const hostConflicts = useHostPortConflicts([formData.httpPort, formData.httpsPort, formData.dashboardPort], { excludeInstanceId: instance.id, enabled: isEditing && formData.role === 'MASTER' });
  const parentName = instance.parentId ? masterInstances.find(m => m.id === instance.parentId)?.name || 'Unknown' : 'Standalone';

  const deployed = !!versionInfo?.image;
  const imageBadge = !deployed
    ? { text: t('containers:config.notDeployed'), className: 'bg-gray-500/20 text-gray-300' }
    : updateAvailable
      ? { text: t('containers:config.updateAvailable'), className: 'bg-yellow-500/20 text-yellow-300' }
      : { text: t('containers:config.upToDate'), className: 'bg-green-500/20 text-green-300' };
  const imageTitle = versionInfo?.imageId ? `${t('containers:config.imageDigest')}: ${versionInfo.imageId.replace('sha256:', '').slice(0, 12)}` : undefined;
  const networks = versionInfo?.networks?.length ? versionInfo.networks.join(', ') : 'N/A';

  return (
    <div className="space-y-8">
      {!isEditing ? (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <h3 className="text-content-primary font-medium">{t('containers:config.instanceConfiguration')}</h3>
            <button onClick={onStartEdit} className="px-3 py-1.5 text-sm text-primary-400 hover:bg-primary-500/10 rounded-lg">{t('common:edit')}</button>
          </div>
          <div className="grid grid-cols-2 gap-6">
            <InfoField label={t('containers:config.name')} value={instance.name} />
            <InfoField label={t('containers:config.role')} value={instance.role} />
            <InfoField label={t('containers:config.container')} value={instance.containerName} mono />
            <InfoField label={t('containers:config.status')} value={instance.status} />
            <InfoField label={t('containers:config.image')} value={versionInfo?.image || '—'} mono title={imageTitle} badge={versionInfo ? imageBadge : undefined} />
            <InfoField label={t('containers:config.networks')} value={networks} mono />
            {instance.role === 'DISPATCHER' && <InfoField label={t('containers:config.parentInstance')} value={parentName} />}
            {instance.role === 'MASTER' && (
              <>
                <InfoField label={t('containers:config.httpPort')} value={String(instance.httpPort)} />
                <InfoField label={t('containers:config.httpsPort')} value={String(instance.httpsPort)} />
                {instance.dashboardPort && <InfoField label={t('containers:config.dashboardPort')} value={String(instance.dashboardPort)} />}
              </>
            )}
            <InfoField label={t('containers:config.domains')} value={String(instance.domains?.length || 0)} />
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          <h3 className="text-content-primary font-medium">{t('common:edit')} {t('common:configuration')}</h3>
          <div className="grid grid-cols-2 gap-6">
            <div><label className="block text-sm text-content-secondary mb-1">{t('containers:config.name')}</label>
              <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className={inputCls} /></div>
            <div><label className="block text-sm text-content-secondary mb-1">{t('containers:config.role')}</label>
              <select value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value as InstanceFormData['role'] })} className={inputCls}>
                <option value="MASTER">Master</option><option value="DISPATCHER">Dispatcher</option>
              </select></div>
          </div>
          {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
            <div><label className="block text-sm text-content-secondary mb-1">{t('containers:config.parentInstance')}</label>
              <select value={formData.parentId} onChange={e => setFormData({ ...formData, parentId: e.target.value })} className={inputCls}>
                <option value="">Standalone</option>
                {masterInstances.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></div>
          )}
          {formData.role === 'MASTER' && (
            <div className="grid grid-cols-3 gap-6">
              <div><label className="block text-sm text-content-secondary mb-1">{t('containers:config.httpPort')}</label>
                <input type="number" value={formData.httpPort} onChange={e => setFormData({ ...formData, httpPort: e.target.value })} className={inputCls} /></div>
              <div><label className="block text-sm text-content-secondary mb-1">{t('containers:config.httpsPort')}</label>
                <input type="number" value={formData.httpsPort} onChange={e => setFormData({ ...formData, httpsPort: e.target.value })} className={inputCls} /></div>
              <div><label className="block text-sm text-content-secondary mb-1">{t('containers:config.dashboardPort')}</label>
                <input type="number" value={formData.dashboardPort} onChange={e => setFormData({ ...formData, dashboardPort: e.target.value })} className={inputCls} /></div>
            </div>
          )}
          {formData.role === 'MASTER' && <HostPortWarning conflicts={hostConflicts} />}
          {/* C1/W2: only the WAF enable flag is written here (PATCH /waf/settings in
              InstanceDetail.handleSubmit); mode/level are edited on /waf/:id. */}
          {formData.role === 'DISPATCHER' && (
            <WafFormFields formData={formData} setFormData={setFormData} instanceId={instance.id} />
          )}
          <InfoField label={t('containers:config.container')} value={instance.containerName} mono />
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onCancel} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
            <button type="submit" disabled={isPending}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50">
              {isPending ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </form>
      )}

    </div>
  );
}
