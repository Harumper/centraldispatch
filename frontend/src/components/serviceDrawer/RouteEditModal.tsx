import { useTranslation } from 'react-i18next';
import {
  PencilIcon,
  TrashIcon,
  ShieldExclamationIcon,
  SignalIcon,
  SignalSlashIcon,
  LockClosedIcon,
  LockOpenIcon,
} from '@heroicons/react/24/outline';
import type { Domain, RouteType, WafMode, WafLevel, Route } from '../../types';

export interface DrawerRouteFormData {
  domainId: string;
  subdomain: string;
  pathPrefix: string;
  type: RouteType;
  enabled: boolean;
  tlsEnabled: boolean;
  websocket: boolean;
  stripPrefix: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
}

interface RouteFormProps {
  routeForm: DrawerRouteFormData;
  setRouteForm: React.Dispatch<React.SetStateAction<DrawerRouteFormData>>;
  domains: Domain[] | undefined;
  editingRoute: Route | null;
  onSave: () => void;
  onCancel: () => void;
  isSaving: boolean;
}

export function RouteForm({ routeForm, setRouteForm, domains, editingRoute, onSave, onCancel, isSaving }: RouteFormProps) {
  const { t } = useTranslation(['services', 'common']);

  return (
    <div className="p-4 bg-surface-tertiary rounded-lg border border-border-secondary space-y-3">
      <h4 className="text-content-primary font-medium text-sm">
        {editingRoute ? t('services:routes.editRoute') : t('services:routes.newRoute')}
      </h4>

      <div>
        <label className="block text-xs text-content-muted mb-1">{t('services:routes.domain')}</label>
        <select
          value={routeForm.domainId}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRouteForm({ ...routeForm, domainId: e.target.value })}
          disabled={!!editingRoute}
          className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded text-content-primary text-sm disabled:opacity-50"
        >
          <option value="">{t('services:routes.selectDomain')}</option>
          {domains?.map((domain) => (
            <option key={domain.id} value={domain.id}>{domain.name}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-content-muted mb-1">{t('services:routes.subdomain')}</label>
          <input
            type="text"
            value={routeForm.subdomain}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, subdomain: e.target.value })}
            placeholder={t('services:routes.subdomainPlaceholder')}
            className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded text-content-primary text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-content-muted mb-1">{t('services:routes.routeType')}</label>
          <select
            value={routeForm.type}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRouteForm({ ...routeForm, type: e.target.value as RouteType })}
            className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded text-content-primary text-sm"
          >
            <option value="HTTP">HTTP</option>
            <option value="TCP">TCP</option>
            <option value="UDP">UDP</option>
          </select>
        </div>
      </div>

      {routeForm.type === 'HTTP' && (
        <div>
          <label className="block text-xs text-content-muted mb-1">{t('services:routes.pathPrefix')}</label>
          <input
            type="text"
            value={routeForm.pathPrefix}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, pathPrefix: e.target.value })}
            placeholder="/api, /v1..."
            className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded text-content-primary text-sm"
          />
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={routeForm.enabled}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, enabled: e.target.checked })}
            className="rounded bg-surface-tertiary border-border-secondary text-primary-500 text-sm" />
          <span className="text-xs text-content-secondary">{t('services:routes.active')}</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={routeForm.tlsEnabled}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, tlsEnabled: e.target.checked })}
            className="rounded bg-surface-tertiary border-border-secondary text-green-500 text-sm" />
          <span className="text-xs text-content-secondary">{t('services:routes.tls')}</span>
        </label>
        {routeForm.type === 'HTTP' && (
          <>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={routeForm.websocket}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, websocket: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-primary-500 text-sm" />
              <span className="text-xs text-content-secondary">{t('services:routes.websocket')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={routeForm.wafEnabled}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, wafEnabled: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-amber-500 text-sm" />
              <span className="text-xs text-content-secondary">{t('services:routes.waf')}</span>
            </label>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onCancel} className="px-3 py-1.5 text-content-secondary hover:text-content-primary text-sm">{t('common:cancel')}</button>
        <button onClick={onSave} disabled={!routeForm.domainId || isSaving}
          className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded text-sm disabled:opacity-50">
          {isSaving ? t('common:saving') : t('common:save')}
        </button>
      </div>
    </div>
  );
}

interface RouteItemProps {
  route: Route;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function RouteItem({ route, onToggle, onEdit, onDelete }: RouteItemProps) {
  const { t } = useTranslation(['services', 'common']);
  const fullDomain = route.subdomain === '@'
    ? route.domain?.name
    : `${route.subdomain}.${route.domain?.name}`;

  return (
    <div className={`p-3 rounded-lg border ${
      route.enabled ? 'bg-surface-tertiary border-border' : 'bg-surface-tertiary/30 border-border/50 opacity-60'
    }`}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-cyan-400 font-mono text-sm">{fullDomain}</span>
            {route.pathPrefix && <span className="text-content-muted font-mono text-xs">{route.pathPrefix}</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {route.type && route.type !== 'HTTP' && (
              <span className={`text-xs px-1.5 py-0.5 rounded ${
                route.type === 'TCP' ? 'bg-blue-500/20 text-blue-300' : 'bg-amber-500/20 text-amber-300'
              }`}>{route.type}</span>
            )}
            {route.tlsEnabled ? (
              <span className="text-xs px-1.5 py-0.5 rounded bg-green-500/20 text-green-300">
                <LockClosedIcon className="h-3 w-3 inline mr-0.5" />{t('services:routes.tls')}
              </span>
            ) : (
              <span className="text-xs px-1.5 py-0.5 rounded bg-surface-tertiary text-content-secondary">
                <LockOpenIcon className="h-3 w-3 inline mr-0.5" />{t('services:routes.noTls')}
              </span>
            )}
            {route.wafEnabled && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                <ShieldExclamationIcon className="h-3 w-3 inline mr-0.5" />{t('services:routes.waf')}
              </span>
            )}
            {route.websocket && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300">WS</span>
            )}
            {!route.enabled && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">{t('common:disabled')}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={onToggle} className={`p-1.5 rounded hover:bg-surface-tertiary ${route.enabled ? 'text-green-400' : 'text-content-muted'}`}
            title={route.enabled ? t('common:disabled') : t('common:enabled')}>
            {route.enabled ? <SignalIcon className="h-4 w-4" /> : <SignalSlashIcon className="h-4 w-4" />}
          </button>
          <button onClick={onEdit} className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded">
            <PencilIcon className="h-4 w-4" />
          </button>
          <button onClick={onDelete} className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded">
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
