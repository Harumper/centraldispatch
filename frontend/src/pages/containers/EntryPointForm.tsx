// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Create/edit form of the entry-points tab (Q3). Presentational: the modal keeps the
 * mutations, the list and the open/close state.
 */
import type { FormEvent } from 'react';
import type { EntryPointFormData } from '../../types/forms';
import type { TransportProtocol, RoutingMode } from '../../types/models';

interface Props {
  epFormData: EntryPointFormData;
  setEpFormData: (d: EntryPointFormData) => void;
  editing: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export default function EntryPointForm({ epFormData, setEpFormData, editing, onSubmit, onCancel }: Props) {
  return (
            <form onSubmit={onSubmit} className="space-y-4">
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
                <button type="button" onClick={onCancel}
                  className="px-4 py-2 text-content-secondary hover:text-content-primary">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white">
                  {editing ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
  );
}
