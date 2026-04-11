import { XMarkIcon } from '@heroicons/react/24/outline';
import type { UseMutationResult } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { WafMode, WafLevel } from '../../types/models';
import type { FlatRoute, EditFormState } from './types';

interface EditRouteModalProps {
  editingRoute: FlatRoute;
  editForm: EditFormState;
  setEditForm: React.Dispatch<React.SetStateAction<EditFormState>>;
  onClose: () => void;
  onSave: () => void;
  updateRouteMutation: UseMutationResult<unknown, Error, { routeId: string; data: EditFormState }, unknown>;
}

export default function EditRouteModal({
  editingRoute,
  editForm,
  setEditForm,
  onClose,
  onSave,
  updateRouteMutation,
}: EditRouteModalProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-semibold text-white">Edit Route</h3>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Domain</label>
            <div className="px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-400">
              {editingRoute.domainName}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Subdomain</label>
            <input
              type="text"
              value={editForm.subdomain}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, subdomain: e.target.value })}
              placeholder="@ for root, or subdomain name"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
            />
            <p className="text-xs text-gray-500 mt-1">Use @ for root domain, or enter subdomain (e.g., api, app.dev)</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Path Prefix (optional)</label>
            <input
              type="text"
              value={editForm.pathPrefix}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, pathPrefix: e.target.value })}
              placeholder="/api, /v1, etc."
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Route Type</label>
            <select
              value={editForm.type}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEditForm({ ...editForm, type: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
            >
              <option value="HTTP">HTTP/HTTPS</option>
              <option value="TCP">TCP</option>
              <option value="UDP">UDP</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Service URL</label>
            <div className="px-3 py-2 bg-gray-900/50 border border-gray-700 rounded-lg text-gray-300 font-mono text-sm">
              {editingRoute.service?.backends?.length
                ? `${editingRoute.service.backends[0].protocol}://${editingRoute.service.backends[0].backend?.host || '?'}:${editingRoute.service.backends[0].port}`
                : editingRoute.serviceUrl || 'No backend configured'}
            </div>
            <p className="text-xs text-gray-600 mt-1">To change the backend URL, edit the service in the Services page.</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.enabled}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, enabled: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm text-gray-300">Enabled</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.tlsEnabled}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, tlsEnabled: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm text-gray-300">TLS</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.websocket}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, websocket: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm text-gray-300">WebSocket</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.stripPrefix}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, stripPrefix: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm text-gray-300">Strip Prefix</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.passHostHeader}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, passHostHeader: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm text-gray-300">Pass Host Header</span>
            </label>
          </div>

          {/* WAF Section */}
          <div className="border-t border-gray-700 pt-4 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.wafEnabled}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, wafEnabled: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm font-medium text-gray-300">Web Application Firewall (WAF)</span>
            </label>
            {editForm.wafEnabled && (
              <div className="grid grid-cols-2 gap-3 pl-6">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Mode</label>
                  <select
                    value={editForm.wafMode}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEditForm({ ...editForm, wafMode: e.target.value as WafMode })}
                    className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500"
                  >
                    <option value="BLOCK">Block</option>
                    <option value="DETECT">Detect only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Level</label>
                  <select
                    value={editForm.wafLevel}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEditForm({ ...editForm, wafLevel: e.target.value as WafLevel })}
                    className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500"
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

          {/* Advanced timeouts */}
          <div className="border-t border-gray-700 pt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Response timeout (sec, 0=disabled)</label>
              <input type="number" min={0} value={editForm.responseTimeout}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, responseTimeout: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Idle timeout (sec, 0=disabled)</label>
              <input type="number" min={0} value={editForm.idleTimeout}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditForm({ ...editForm, idleTimeout: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500" />
            </div>
          </div>

          <div className="p-3 bg-gray-900 rounded-lg">
            <div className="text-xs text-gray-500 mb-1">Preview</div>
            <div className="text-sm text-white font-mono">
              {editForm.subdomain === '@'
                ? editingRoute.domainName
                : `${editForm.subdomain}.${editingRoute.domainName}`}
              {editForm.pathPrefix && <span className="text-gray-500">{editForm.pathPrefix}</span>}
              <span className="text-gray-600"> → </span>
              <span className="text-orange-400">{editingRoute.service?.backends?.[0] ? `${editingRoute.service.backends[0].protocol}://${editingRoute.service.backends[0].backend?.host || '?'}:${editingRoute.service.backends[0].port}` : editingRoute.serviceUrl || '...'}</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-gray-400 hover:text-white transition-colors">
            Cancel
          </button>
          <button
            onClick={onSave}
            disabled={updateRouteMutation.isPending}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg transition-colors disabled:opacity-50"
          >
            {updateRouteMutation.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        {updateRouteMutation.isError && (
          <div className="mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-300 text-sm">
            {(updateRouteMutation.error as AxiosError<{ error?: string }>)?.response?.data?.error || 'Failed to update route'}
          </div>
        )}
      </div>
    </div>
  );
}
