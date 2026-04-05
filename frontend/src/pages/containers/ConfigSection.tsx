import type { FormEvent } from 'react';
import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';
import type { InstanceFormData } from './InstanceFormModal';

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
  onDelete: () => void;
  hasDomains: boolean;
}

const inputCls = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50';

function InfoField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="p-4 bg-gray-900/50 rounded-lg">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className={`text-white text-base ${mono ? 'font-mono' : ''}`}>{value}</p>
    </div>
  );
}

export default function ConfigSection({ instance, formData, setFormData, isEditing, onStartEdit, onCancel, onSubmit, masterInstances, isPending, onDelete, hasDomains }: ConfigSectionProps) {
  const parentName = instance.parentId ? masterInstances.find(m => m.id === instance.parentId)?.name || 'Unknown' : 'Standalone';

  return (
    <div className="space-y-8">
      {!isEditing ? (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <h3 className="text-white font-medium">Instance Configuration</h3>
            <button onClick={onStartEdit} className="px-3 py-1.5 text-sm text-primary-400 hover:bg-primary-500/10 rounded-lg">Edit</button>
          </div>
          <div className="grid grid-cols-2 gap-6">
            <InfoField label="Name" value={instance.name} />
            <InfoField label="Role" value={instance.role} />
            <InfoField label="Container" value={instance.containerName} mono />
            <InfoField label="Status" value={instance.status} />
            {instance.role === 'DISPATCHER' && <InfoField label="Parent Instance" value={parentName} />}
            {instance.role === 'MASTER' && (
              <>
                <InfoField label="HTTP Port" value={String(instance.httpPort)} />
                <InfoField label="HTTPS Port" value={String(instance.httpsPort)} />
                {instance.dashboardPort && <InfoField label="Dashboard Port" value={String(instance.dashboardPort)} />}
              </>
            )}
            <InfoField label="Docker Network" value={instance.dockerNetwork || 'N/A'} />
            <InfoField label="Domains" value={String(instance.domains?.length || 0)} />
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          <h3 className="text-white font-medium">Edit Configuration</h3>
          <div className="grid grid-cols-2 gap-6">
            <div><label className="block text-sm text-gray-400 mb-1">Name</label>
              <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className={inputCls} /></div>
            <div><label className="block text-sm text-gray-400 mb-1">Role</label>
              <select value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value as InstanceFormData['role'] })} className={inputCls}>
                <option value="MASTER">Master</option><option value="DISPATCHER">Dispatcher</option>
              </select></div>
          </div>
          {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
            <div><label className="block text-sm text-gray-400 mb-1">Parent Instance</label>
              <select value={formData.parentId} onChange={e => setFormData({ ...formData, parentId: e.target.value })} className={inputCls}>
                <option value="">Standalone</option>
                {masterInstances.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></div>
          )}
          {formData.role === 'MASTER' && (
            <div className="grid grid-cols-3 gap-6">
              <div><label className="block text-sm text-gray-400 mb-1">HTTP Port</label>
                <input type="number" value={formData.httpPort} onChange={e => setFormData({ ...formData, httpPort: e.target.value })} className={inputCls} /></div>
              <div><label className="block text-sm text-gray-400 mb-1">HTTPS Port</label>
                <input type="number" value={formData.httpsPort} onChange={e => setFormData({ ...formData, httpsPort: e.target.value })} className={inputCls} /></div>
              <div><label className="block text-sm text-gray-400 mb-1">Dashboard Port</label>
                <input type="number" value={formData.dashboardPort} onChange={e => setFormData({ ...formData, dashboardPort: e.target.value })} className={inputCls} /></div>
            </div>
          )}
          <InfoField label="Container" value={instance.containerName} mono />
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onCancel} className="px-4 py-2 text-gray-400 hover:text-white">Cancel</button>
            <button type="submit" disabled={isPending}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50">
              {isPending ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* Danger Zone */}
      <div className="border-t border-red-500/20 pt-6">
        <div className="flex items-center gap-2 mb-3">
          <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
          <h3 className="text-red-400 font-medium">Danger Zone</h3>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-300">Delete this instance</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {hasDomains ? 'Detach all domains before deleting.' : 'This action cannot be undone.'}
            </p>
          </div>
          <button onClick={onDelete} disabled={hasDomains}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            <TrashIcon className="h-4 w-4" /> Delete Instance
          </button>
        </div>
      </div>
    </div>
  );
}
