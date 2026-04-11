import { useTranslation } from 'react-i18next';
import {
  ScaleIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { WizardFormData } from '../ServiceWizard';
import type { LoadBalancerStrategy } from '../../types/models';
import BackendSelector from '../BackendSelector';

interface StepServiceInfoProps {
  formData: WizardFormData;
  setFormData: (data: WizardFormData) => void;
}

export default function StepServiceInfo({ formData, setFormData }: StepServiceInfoProps) {
  const { t } = useTranslation(['services', 'common']);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('services:general.name')} *</label>
        <input
          type="text"
          value={formData.name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, name: e.target.value })}
          placeholder={t('services:wizardInfo.namePlaceholder')}
          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
        />
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('services:general.description')}</label>
        <input
          type="text"
          value={formData.description}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, description: e.target.value })}
          placeholder={t('services:wizardInfo.descriptionPlaceholder')}
          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
        />
      </div>

      {/* Load Balancer Toggle */}
      <div className="p-4 bg-surface-tertiary rounded-lg border border-border">
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={formData.loadBalancer}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, loadBalancer: e.target.checked })}
            className="rounded bg-surface-tertiary border-border-secondary text-purple-500 focus:ring-purple-500"
          />
          <div className="flex items-center gap-2">
            <ScaleIcon className="h-5 w-5 text-purple-400" />
            <span className="text-content-primary font-medium">{t('services:wizardInfo.enableLoadBalancer')}</span>
          </div>
        </label>
        <p className="text-xs text-content-muted mt-2 ml-7">
          {t('services:wizardInfo.lbDescription')}
        </p>
      </div>

      {/* Single Backend Mode */}
      {!formData.loadBalancer && (
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <label className="block text-sm text-content-secondary mb-1">{t('services:wizardInfo.hostIp')} *</label>
            <input
              type="text"
              value={formData.host}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, host: e.target.value })}
              placeholder="192.168.1.100 or hostname"
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('services:wizardInfo.port')} *</label>
            <input
              type="number"
              value={formData.port}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, port: e.target.value })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            />
          </div>
        </div>
      )}

      {/* Load Balancer Configuration */}
      {formData.loadBalancer && (
        <div className="space-y-4 p-4 bg-purple-500/10 border border-purple-500/30 rounded-lg">
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('services:backends.strategy')}</label>
            <select
              value={formData.lbStrategy}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, lbStrategy: e.target.value as LoadBalancerStrategy })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-purple-500"
            >
              <option value="ROUND_ROBIN">Round Robin</option>
              <option value="WEIGHTED">Weighted</option>
              <option value="FAILOVER">Failover</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-content-secondary mb-2">{t('services:wizardInfo.backendServers')} *</label>
            <div className="space-y-2">
              {formData.backends.map((backend, index) => (
                <div key={index} className="grid grid-cols-[1fr_80px_100px_60px_40px] gap-2 items-center">
                  <BackendSelector
                    value={backend.backendId}
                    onChange={(backendId) => {
                      const newBackends = [...formData.backends];
                      newBackends[index] = { ...newBackends[index], backendId };
                      setFormData({ ...formData, backends: newBackends });
                    }}
                  />
                  <input
                    type="number" min={1} max={65535} value={backend.port}
                    onChange={(e) => {
                      const newBackends = [...formData.backends];
                      newBackends[index] = { ...newBackends[index], port: parseInt(e.target.value) || 0 };
                      setFormData({ ...formData, backends: newBackends });
                    }}
                    placeholder="Port"
                    className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-purple-500"
                  />
                  <select
                    value={backend.protocol}
                    onChange={(e) => {
                      const newBackends = [...formData.backends];
                      newBackends[index] = { ...newBackends[index], protocol: e.target.value };
                      setFormData({ ...formData, backends: newBackends });
                    }}
                    className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-purple-500"
                  >
                    <option value="http">http</option>
                    <option value="https">https</option>
                    <option value="tcp">tcp</option>
                    <option value="udp">udp</option>
                  </select>
                  {formData.lbStrategy === 'WEIGHTED' ? (
                    <input
                      type="number" min={1} max={100} value={backend.weight}
                      onChange={(e) => {
                        const newBackends = [...formData.backends];
                        newBackends[index] = { ...newBackends[index], weight: parseInt(e.target.value, 10) || 1 };
                        setFormData({ ...formData, backends: newBackends });
                      }}
                      className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-purple-500"
                      title={t('services:backends.weight')}
                    />
                  ) : <div />}
                  {formData.backends.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        const newBackends = formData.backends.filter((_, i) => i !== index);
                        setFormData({ ...formData, backends: newBackends });
                      }}
                      className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  ) : <div />}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setFormData({
                  ...formData,
                  backends: [...formData.backends, { backendId: null, port: 80, protocol: 'http', weight: 1 }]
                });
              }}
              className="mt-2 flex items-center gap-1 text-sm text-purple-400 hover:text-purple-300"
            >
              <PlusIcon className="h-4 w-4" /> {t('services:backends.addBackend')}
            </button>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.lbStickySessions}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, lbStickySessions: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-purple-500 focus:ring-purple-500"
              />
              <span className="text-sm text-content-secondary">{t('services:wizardInfo.stickySessions')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.lbHealthCheck}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, lbHealthCheck: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-purple-500 focus:ring-purple-500"
              />
              <span className="text-sm text-content-secondary">{t('services:wizardInfo.healthCheck')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.lbPassHostHeader}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, lbPassHostHeader: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-purple-500 focus:ring-purple-500"
              />
              <span className="text-sm text-content-secondary">{t('services:wizardInfo.passHostHeader')}</span>
            </label>
          </div>
        </div>
      )}

      {/* Protocol */}
      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('services:wizardInfo.backendProtocol')}</label>
        <select
          value={formData.protocol}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, protocol: e.target.value })}
          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
        >
          <option value="http">HTTP</option>
          <option value="https">HTTPS</option>
          <option value="h2c">H2C (HTTP/2 sans TLS)</option>
          <option value="tcp">TCP</option>
          <option value="udp">UDP</option>
        </select>
      </div>
    </div>
  );
}
