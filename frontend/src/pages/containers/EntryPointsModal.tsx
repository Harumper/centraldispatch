// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { traefikApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import {
  PlusIcon,
  XMarkIcon,
  PencilIcon,
  TrashIcon,
  BoltIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance, EntryPoint, TransportProtocol, RoutingMode } from '../../types';
import type { EntryPointFormData } from '../../types/forms';
import type { AxiosError } from 'axios';

interface EntryPointsModalProps {
  selectedInstance: TraefikInstance;
  onClose: () => void;
  inline?: boolean;
}

const getRoutingModeLabel = (mode: RoutingMode): string => {
  const labels: Record<string, string> = { HTTP: 'HTTP', HTTPS: 'HTTPS', TCP_PASSTHROUGH: 'TCP', UDP_PASSTHROUGH: 'UDP' };
  return labels[mode] || mode;
};

const getTransportColor = (transport: TransportProtocol): string =>
  transport === 'UDP' ? 'bg-orange-500/20 text-orange-300' : 'bg-blue-500/20 text-blue-300';

const getRoutingColor = (mode: RoutingMode): string => {
  const colors: Record<string, string> = {
    HTTP: 'bg-green-500/20 text-green-300',
    HTTPS: 'bg-emerald-500/20 text-emerald-300',
    TCP_PASSTHROUGH: 'bg-purple-500/20 text-purple-300',
    UDP_PASSTHROUGH: 'bg-amber-500/20 text-amber-300',
  };
  return colors[mode] || 'bg-gray-500/20 text-gray-300';
};

const defaultEpFormData: EntryPointFormData = {
  name: '', port: '', transport: 'TCP', routingMode: 'HTTP',
  tlsEnabled: false, certResolver: '', proxyProtocol: false,
  forwardedHeaders: true,
  readTimeoutSec: 600, writeTimeoutSec: 0, idleTimeoutSec: 180,
  description: '',
};

export default function EntryPointsModal({ selectedInstance, onClose, inline }: EntryPointsModalProps) {
  const { t } = useTranslation(['common']);
  const confirm = useConfirm();
  const [entryPoints, setEntryPoints] = useState<EntryPoint[]>([]);
  const [showEntryPointForm, setShowEntryPointForm] = useState<boolean>(false);
  const [editingEntryPoint, setEditingEntryPoint] = useState<EntryPoint | null>(null);
  const [epFormData, setEpFormData] = useState<EntryPointFormData>({ ...defaultEpFormData });
  const [loaded, setLoaded] = useState<boolean>(false);

  const resetEpForm = (): void => { setEpFormData({ ...defaultEpFormData }); setEditingEntryPoint(null); };

  const loadEntryPoints = async (instanceId: string): Promise<void> => {
    try {
      const res = await traefikApi.getEntryPoints(instanceId);
      setEntryPoints(res.data);
    } catch {
      toast.error('Failed to load entry points');
    }
  };

  if (!loaded) { setLoaded(true); loadEntryPoints(selectedInstance.id); }

  const createEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, data }: { instanceId: string; data: Record<string, unknown> }) =>
      traefikApi.createEntryPoint(instanceId, data),
    onSuccess: () => {
      toast.success('Entry point created');
      loadEntryPoints(selectedInstance.id);
      setShowEntryPointForm(false);
      resetEpForm();
    },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || 'Failed to create'),
  });

  const updateEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, epId, data }: { instanceId: string; epId: string; data: Record<string, unknown> }) =>
      traefikApi.updateEntryPoint(instanceId, epId, data),
    onSuccess: () => {
      toast.success('Entry point updated');
      loadEntryPoints(selectedInstance.id);
      setShowEntryPointForm(false);
      resetEpForm();
    },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || 'Failed to update'),
  });

  const deleteEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, epId }: { instanceId: string; epId: string }) =>
      traefikApi.deleteEntryPoint(instanceId, epId),
    onSuccess: () => { toast.success('Entry point deleted'); loadEntryPoints(selectedInstance.id); },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || 'Failed to delete'),
  });

  const createDefaultEpMutation = useMutation({
    mutationFn: (instanceId: string) => traefikApi.createDefaultEntryPoints(instanceId),
    onSuccess: () => { toast.success('Default entry points created'); loadEntryPoints(selectedInstance.id); },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || 'Failed to create defaults'),
  });

  const handleEditEntryPoint = (ep: EntryPoint): void => {
    setEditingEntryPoint(ep);
    setEpFormData({
      name: ep.name, port: ep.port, transport: ep.transport,
      routingMode: ep.routingMode, tlsEnabled: ep.tlsEnabled,
      certResolver: ep.certResolver || '', proxyProtocol: ep.proxyProtocol,
      forwardedHeaders: ep.forwardedHeaders,
      readTimeoutSec: ep.readTimeoutSec ?? 600,
      writeTimeoutSec: ep.writeTimeoutSec ?? 0,
      idleTimeoutSec: ep.idleTimeoutSec ?? 180,
      description: ep.description || '',
    });
    setShowEntryPointForm(true);
  };

  const handleEpSubmit = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const data: Record<string, unknown> = {
      ...epFormData, port: parseInt(String(epFormData.port)),
      certResolver: epFormData.certResolver || null, description: epFormData.description || null,
      readTimeoutSec: epFormData.readTimeoutSec === '' ? 600 : epFormData.readTimeoutSec,
      writeTimeoutSec: epFormData.writeTimeoutSec === '' ? 0 : epFormData.writeTimeoutSec,
      idleTimeoutSec: epFormData.idleTimeoutSec === '' ? 180 : epFormData.idleTimeoutSec,
    };
    if (editingEntryPoint) {
      updateEntryPointMutation.mutate({ instanceId: selectedInstance.id, epId: editingEntryPoint.id, data });
    } else {
      createEntryPointMutation.mutate({ instanceId: selectedInstance.id, data });
    }
  };

  const handleClose = (): void => { setShowEntryPointForm(false); resetEpForm(); onClose(); };

  const content = (
        <div>
          {!inline && (
            <div className="p-6 border-b border-border flex items-center justify-between">
              <h2 className="text-xl font-semibold text-content-primary">Entry Points - {selectedInstance.name}</h2>
              <button onClick={handleClose} aria-label={t('common:closeDialog')} className="p-1 text-content-secondary hover:text-content-primary"><XMarkIcon className="h-6 w-6" /></button>
            </div>
          )}
        <div className={inline ? '' : 'p-6'}>
          {!showEntryPointForm ? (
            selectedInstance.role === 'DISPATCHER' && selectedInstance.parentId ? (
              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-6 text-center">
                <p className="text-blue-400 mb-2">Internal Dispatcher</p>
                <p className="text-content-secondary text-sm">Entry points are managed by the Master instance</p>
              </div>
            ) : (
              <>
                <div className="flex gap-2 mb-4">
                  <button onClick={() => setShowEntryPointForm(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white">
                    <PlusIcon className="h-4 w-4" />Add Entry Point
                  </button>
                  <button onClick={() => createDefaultEpMutation.mutate(selectedInstance.id)}
                    className="px-4 py-2 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary text-content-primary">Create Defaults</button>
                </div>
                {entryPoints.length === 0 ? (
                  <div className="text-center py-8 text-content-secondary">
                    <BoltIcon className="h-10 w-10 mx-auto mb-2 opacity-50" /><p>No entry points configured</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {entryPoints.map((ep) => (
                      <div key={ep.id} className="flex items-center justify-between p-4 bg-surface-tertiary rounded-lg">
                        <div className="flex items-center gap-3">
                          <span className="font-medium text-content-primary">{ep.name}</span>
                          <span className="text-content-secondary font-mono">:{ep.port}</span>
                          <span className={`text-xs px-2 py-0.5 rounded ${getTransportColor(ep.transport)}`}>{ep.transport}</span>
                          <span className={`text-xs px-2 py-0.5 rounded ${getRoutingColor(ep.routingMode)}`}>{getRoutingModeLabel(ep.routingMode)}</span>
                          {ep.tlsEnabled && <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300">TLS</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => handleEditEntryPoint(ep)} className="p-1 text-content-secondary hover:text-content-primary"><PencilIcon className="h-4 w-4" /></button>
                          <button onClick={async () => { if (await confirm({ title: 'Delete Entry Point', message: 'Delete this entry point?', confirmLabel: 'Delete', variant: 'danger' })) deleteEntryPointMutation.mutate({ instanceId: selectedInstance.id, epId: ep.id }); }}
                            className="p-1 text-red-400 hover:text-red-300"><TrashIcon className="h-4 w-4" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )
          ) : (
            <form onSubmit={handleEpSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Name</label>
                  <input type="text" value={epFormData.name}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, name: e.target.value })}
                    placeholder="web, websecure" className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary" required />
                </div>
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Port</label>
                  <input type="number" value={epFormData.port}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, port: e.target.value === '' ? '' : parseInt(e.target.value) })}
                    className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary" required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Transport</label>
                  <select value={epFormData.transport}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEpFormData({ ...epFormData, transport: e.target.value as TransportProtocol })}
                    className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary">
                    <option value="TCP">TCP</option><option value="UDP">UDP</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Routing</label>
                  <select value={epFormData.routingMode}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEpFormData({ ...epFormData, routingMode: e.target.value as RoutingMode })}
                    className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary">
                    <option value="HTTP">HTTP</option><option value="HTTPS">HTTPS</option>
                    <option value="TCP_PASSTHROUGH">TCP Passthrough</option><option value="UDP_PASSTHROUGH">UDP Passthrough</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={epFormData.tlsEnabled}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, tlsEnabled: e.target.checked })}
                    className="rounded bg-surface-tertiary border-border-secondary" /><span className="text-sm text-content-secondary">TLS</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={epFormData.proxyProtocol}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, proxyProtocol: e.target.checked })}
                    className="rounded bg-surface-tertiary border-border-secondary" /><span className="text-sm text-content-secondary">Proxy Protocol</span>
                </label>
              </div>
              {(epFormData.routingMode === 'HTTP' || epFormData.routingMode === 'HTTPS') && (
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Responding timeouts (seconds, 0 = unlimited)</label>
                  <div className="grid grid-cols-3 gap-4">
                    {([
                      ['readTimeoutSec', 'Read (uploads)'],
                      ['writeTimeoutSec', 'Write (responses)'],
                      ['idleTimeoutSec', 'Idle (keep-alive)'],
                    ] as const).map(([key, label]) => (
                      <div key={key}>
                        <label className="block text-xs text-content-muted mb-1">{label}</label>
                        <input type="number" min={0} max={86400} value={epFormData[key]}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, [key]: e.target.value === '' ? '' : parseInt(e.target.value) })}
                          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary" />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-content-muted mt-1">Read timeout must exceed your longest upload (e.g. docker push of a large layer). Traefik defaults: 60 / 0 / 180.</p>
                </div>
              )}
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => { setShowEntryPointForm(false); resetEpForm(); }}
                  className="px-4 py-2 text-content-secondary hover:text-content-primary">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white">
                  {editingEntryPoint ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
  );

  if (inline) return content;

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50 p-4">
      <div className="bg-surface-secondary rounded-xl w-full max-w-3xl border border-border max-h-[90vh] overflow-y-auto">
        {content}
      </div>
    </div>
  );
}
