import type { FormEvent } from 'react';
import type { TraefikInstance, TraefikRole, WafMode, WafLevel } from '../../types/models';

export interface InstanceFormData {
  name: string;
  description: string;
  role: TraefikRole;
  parentId: string;
  httpPort: number | string;
  httpsPort: number | string;
  dashboardPort: number | string;
  dockerEnabled: boolean;
  dockerNetwork: string;
  dockerExposedByDefault: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
}

export const INITIAL_FORM_DATA: InstanceFormData = {
  name: '',
  description: '',
  role: 'DISPATCHER',
  parentId: '',
  httpPort: 80,
  httpsPort: 443,
  dashboardPort: '',
  dockerEnabled: false,
  dockerNetwork: '',
  dockerExposedByDefault: false,
  wafEnabled: false,
  wafMode: 'BLOCK',
  wafLevel: 'MEDIUM',
};

export function instanceToFormData(instance: TraefikInstance): InstanceFormData {
  return {
    name: instance.name,
    description: instance.description || '',
    role: instance.role,
    parentId: instance.parentId || '',
    httpPort: instance.httpPort,
    httpsPort: instance.httpsPort,
    dashboardPort: instance.dashboardPort || '',
    dockerEnabled: instance.dockerEnabled || false,
    dockerNetwork: instance.dockerNetwork || '',
    dockerExposedByDefault: instance.dockerExposedByDefault || false,
    wafEnabled: instance.wafEnabled || false,
    wafMode: instance.wafMode || 'BLOCK',
    wafLevel: instance.wafLevel || 'MEDIUM',
  };
}

interface InstanceFormModalProps {
  formData: InstanceFormData;
  setFormData: (data: InstanceFormData) => void;
  editingInstance: TraefikInstance | null;
  masterInstances: TraefikInstance[];
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
}

export default function InstanceFormModal({
  formData,
  setFormData,
  editingInstance,
  masterInstances,
  onSubmit,
  onClose,
}: InstanceFormModalProps) {
  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50 p-4">
      <div className="bg-surface-secondary rounded-xl w-full max-w-lg border border-border max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-border">
          <h2 className="text-xl font-semibold text-content-primary">
            {editingInstance ? 'Edit Instance' : 'New Traefik Instance'}
          </h2>
        </div>
        <form onSubmit={onSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
              required
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Description</label>
            <input
              type="text"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Role</label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value as TraefikRole })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            >
              <option value="MASTER">Master (Public entrypoint)</option>
              <option value="DISPATCHER">Dispatcher (Internal)</option>
            </select>
          </div>

          {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
            <div>
              <label className="block text-sm text-content-secondary mb-1">Parent Instance</label>
              <select
                value={formData.parentId}
                onChange={(e) => setFormData({ ...formData, parentId: e.target.value })}
                className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
              >
                <option value="">None</option>
                {masterInstances.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          )}

          {formData.role === 'MASTER' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-sm text-content-secondary mb-1">HTTP</label>
                <input
                  type="number"
                  value={formData.httpPort}
                  onChange={(e) => setFormData({ ...formData, httpPort: e.target.value })}
                  className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">HTTPS</label>
                <input
                  type="number"
                  value={formData.httpsPort}
                  onChange={(e) => setFormData({ ...formData, httpsPort: e.target.value })}
                  className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">Dashboard</label>
                <input
                  type="number"
                  value={formData.dashboardPort}
                  onChange={(e) => setFormData({ ...formData, dashboardPort: e.target.value })}
                  placeholder="Optional"
                  className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
                />
              </div>
            </div>
          )}

          {/* Docker Provider */}
          <div className="border-t border-border pt-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-sm font-medium text-content-secondary">Docker Provider</h4>
                <p className="text-xs text-content-muted">Auto-discover containers via labels</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.dockerEnabled}
                  onChange={(e) => setFormData({ ...formData, dockerEnabled: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-600" />
              </label>
            </div>
            {formData.dockerEnabled && (
              <input
                type="text"
                value={formData.dockerNetwork}
                onChange={(e) => setFormData({ ...formData, dockerNetwork: e.target.value })}
                placeholder="Docker network name"
                className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
              />
            )}
          </div>

          {/* WAF (Dispatcher only) */}
          {formData.role === 'DISPATCHER' && (
            <div className="border-t border-border pt-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h4 className="text-sm font-medium text-content-secondary">WAF Protection</h4>
                  <p className="text-xs text-content-muted">NGINX + ModSecurity + OWASP CRS</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.wafEnabled}
                    onChange={(e) => setFormData({ ...formData, wafEnabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600" />
                </label>
              </div>
              {formData.wafEnabled && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-content-muted mb-1">Mode</label>
                    <select
                      value={formData.wafMode}
                      onChange={(e) => setFormData({ ...formData, wafMode: e.target.value as WafMode })}
                      className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
                    >
                      <option value="BLOCK">Block attacks</option>
                      <option value="DETECT">Detect only</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-content-muted mb-1">Level</label>
                    <select
                      value={formData.wafLevel}
                      onChange={(e) => setFormData({ ...formData, wafLevel: e.target.value as WafLevel })}
                      className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
                    >
                      <option value="LOW">Low (PL1)</option>
                      <option value="MEDIUM">Medium (PL2)</option>
                      <option value="HIGH">High (PL3)</option>
                      <option value="PARANOID">Paranoid (PL4)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-content-secondary hover:text-content-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white"
            >
              {editingInstance ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
