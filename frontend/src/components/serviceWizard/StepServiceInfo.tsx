import { useTranslation } from 'react-i18next';
import {
  ScaleIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { WizardFormData, WizardBackend } from './wizardTypes';
import { LOAD_BALANCER_STRATEGIES, LOAD_BALANCER_STRATEGY_LABELS, type LoadBalancerStrategy } from '../../types/models';
import BackendInput from '../BackendInput';

interface StepServiceInfoProps {
  formData: WizardFormData;
  setFormData: (data: WizardFormData) => void;
}

function ensureAtLeastOne(backends: WizardBackend[]): WizardBackend[] {
  if (backends.length > 0) return backends;
  return [{ backendId: null, host: '', port: 80, protocol: 'http', weight: 1 }];
}

export default function StepServiceInfo({ formData, setFormData }: StepServiceInfoProps) {
  const { t } = useTranslation(['services', 'common']);

  const backends = ensureAtLeastOne(formData.backends);

  const updateBackend = (index: number, patch: Partial<WizardBackend>) => {
    const next = [...backends];
    next[index] = { ...next[index], ...patch };
    setFormData({ ...formData, backends: next });
  };

  const toggleLoadBalancer = (enabled: boolean) => {
    // Keep the first backend when switching; drop the rest when disabling LB.
    const next = enabled ? backends : backends.slice(0, 1);
    setFormData({ ...formData, loadBalancer: enabled, backends: ensureAtLeastOne(next) });
  };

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
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => toggleLoadBalancer(e.target.checked)}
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
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('services:wizardInfo.backendServers')} *</label>
          <div className="grid grid-cols-[1fr_100px_120px] gap-2 items-center">
            <BackendInput
              value={{ backendId: backends[0].backendId, host: backends[0].host, ephemeral: backends[0].ephemeral }}
              onChange={(v) => updateBackend(0, v)}
            />
            <input
              type="number" min={1} max={65535} value={backends[0].port}
              onChange={(e) => updateBackend(0, { port: parseInt(e.target.value) || 0 })}
              placeholder="Port"
              className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500"
            />
            <select
              value={backends[0].protocol}
              onChange={(e) => updateBackend(0, { protocol: e.target.value })}
              className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500"
            >
              <option value="http">http</option>
              <option value="https">https</option>
              <option value="tcp">tcp</option>
              <option value="udp">udp</option>
            </select>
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
              {LOAD_BALANCER_STRATEGIES.map(s => <option key={s} value={s}>{LOAD_BALANCER_STRATEGY_LABELS[s]}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-sm text-content-secondary mb-2">{t('services:wizardInfo.backendServers')} *</label>
            <div className="space-y-2">
              {backends.map((backend, index) => (
                <div key={index} className="grid grid-cols-[1fr_80px_100px_60px_40px] gap-2 items-center">
                  <BackendInput
                    value={{ backendId: backend.backendId, host: backend.host, ephemeral: backend.ephemeral }}
                    onChange={(v) => updateBackend(index, v)}
                  />
                  <input
                    type="number" min={1} max={65535} value={backend.port}
                    onChange={(e) => updateBackend(index, { port: parseInt(e.target.value) || 0 })}
                    placeholder="Port"
                    className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-purple-500"
                  />
                  <select
                    value={backend.protocol}
                    onChange={(e) => updateBackend(index, { protocol: e.target.value })}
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
                      onChange={(e) => updateBackend(index, { weight: parseInt(e.target.value, 10) || 1 })}
                      className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-purple-500"
                      title={t('services:backends.weight')}
                    />
                  ) : <div />}
                  {backends.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, backends: backends.filter((_, i) => i !== index) })}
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
                  backends: [...backends, { backendId: null, host: '', port: 80, protocol: 'http', weight: 1 }]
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

      <label className="flex items-start gap-3 p-3 bg-surface-tertiary/50 border border-border-secondary rounded-lg cursor-pointer hover:border-amber-500/40">
        <input
          type="checkbox"
          checked={formData.insecureSkipVerify}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, insecureSkipVerify: e.target.checked })}
          className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-amber-500 focus:ring-amber-500"
        />
        <div className="flex-1">
          <span className="text-sm text-content-primary font-medium">Skip TLS verification</span>
          <p className="text-xs text-content-muted mt-0.5">
            Accept self-signed or mismatched certificates on the backend (Proxmox, iDRAC, IPMI, …). Only enable when you know the backend is trustworthy on the LAN.
          </p>
        </div>
      </label>
    </div>
  );
}
