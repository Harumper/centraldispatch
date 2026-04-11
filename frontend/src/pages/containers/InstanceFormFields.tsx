import type { TraefikInstance, TraefikRole, WafMode, WafLevel } from '../../types/models';
import type { InstanceFormData } from './instanceFormTypes';

interface InstanceFormFieldsProps {
  formData: InstanceFormData;
  setFormData: (data: InstanceFormData) => void;
  masterInstances: TraefikInstance[];
}

const INPUT_CLASS =
  'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500';

export default function InstanceFormFields({ formData, setFormData, masterInstances }: InstanceFormFieldsProps) {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm text-content-secondary mb-1">Name *</label>
        <input
          type="text"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          className={INPUT_CLASS}
          required
          autoFocus
        />
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">Description</label>
        <input
          type="text"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">Role</label>
        <select
          value={formData.role}
          onChange={(e) => setFormData({ ...formData, role: e.target.value as TraefikRole })}
          className={INPUT_CLASS}
        >
          <option value="MASTER">Master — receives traffic from the internet on HTTP/HTTPS ports</option>
          <option value="DISPATCHER">Dispatcher — sits behind a master, routes to internal services</option>
        </select>
        <p className="text-xs text-content-muted mt-1">
          You usually have one master exposed publicly and multiple dispatchers behind it, one per group of services.
        </p>
      </div>

      {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
        <div>
          <label className="block text-sm text-content-secondary mb-1">Parent instance</label>
          <select
            value={formData.parentId}
            onChange={(e) => setFormData({ ...formData, parentId: e.target.value })}
            className={INPUT_CLASS}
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
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">HTTPS</label>
            <input
              type="number"
              value={formData.httpsPort}
              onChange={(e) => setFormData({ ...formData, httpsPort: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Dashboard</label>
            <input
              type="number"
              value={formData.dashboardPort}
              onChange={(e) => setFormData({ ...formData, dashboardPort: e.target.value })}
              placeholder="Optional"
              className={INPUT_CLASS}
            />
          </div>
        </div>
      )}

      {/* Docker Provider */}
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h4 className="text-sm font-medium text-content-secondary">Docker provider</h4>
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
          <div className="space-y-3">
            <input
              type="text"
              value={formData.dockerNetwork}
              onChange={(e) => setFormData({ ...formData, dockerNetwork: e.target.value })}
              placeholder="Docker network name"
              className={INPUT_CLASS}
            />
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.dockerExposedByDefault}
                onChange={(e) => setFormData({ ...formData, dockerExposedByDefault: e.target.checked })}
                className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500"
              />
              <div>
                <span className="text-sm text-content-secondary">Expose by default</span>
                <p className="text-xs text-content-muted">If enabled, every discovered container is exposed unless explicitly opted out with a Traefik label. Off means each container must opt in.</p>
              </div>
            </label>
          </div>
        )}
      </div>

      {/* WAF (Dispatcher only) */}
      {formData.role === 'DISPATCHER' && (
        <div className="border-t border-border pt-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-sm font-medium text-content-secondary">WAF protection</h4>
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
    </div>
  );
}
