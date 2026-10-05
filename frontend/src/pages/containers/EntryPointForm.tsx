// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Create/edit form of the entry-points tab (Q3). Presentational: the modal keeps the
 * mutations, the list and the open/close state.
 */
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntryPointFormData } from '../../types/forms';
import type { TransportProtocol, RoutingMode } from '../../types/models';
import { INPUT_CLASS_BARE } from '../../lib/ui';

interface Props {
  epFormData: EntryPointFormData;
  setEpFormData: (d: EntryPointFormData) => void;
  editing: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export default function EntryPointForm({ epFormData, setEpFormData, editing, onSubmit, onCancel }: Props) {
  const { t } = useTranslation(['containers', 'common']);
  return (
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-content-secondary mb-1">{t('containers:entryPoints.name')}</label>
                  <input type="text" value={epFormData.name}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, name: e.target.value })}
                    placeholder="web, websecure" className={INPUT_CLASS_BARE} required />
                </div>
                <div>
                  <label className="block text-sm text-content-secondary mb-1">{t('containers:entryPoints.port')}</label>
                  <input type="number" value={epFormData.port}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, port: e.target.value === '' ? '' : parseInt(e.target.value) })}
                    className={INPUT_CLASS_BARE} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-content-secondary mb-1">{t('containers:entryPoints.transport')}</label>
                  <select value={epFormData.transport}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEpFormData({ ...epFormData, transport: e.target.value as TransportProtocol })}
                    className={INPUT_CLASS_BARE}>
                    <option value="TCP">TCP</option><option value="UDP">UDP</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-content-secondary mb-1">{t('containers:entryPoints.routing')}</label>
                  <select value={epFormData.routingMode}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEpFormData({ ...epFormData, routingMode: e.target.value as RoutingMode })}
                    className={INPUT_CLASS_BARE}>
                    <option value="HTTP">HTTP</option><option value="HTTPS">HTTPS</option>
                    <option value="TCP_PASSTHROUGH">{t('containers:entryPoints.tcpPassthrough')}</option><option value="UDP_PASSTHROUGH">{t('containers:entryPoints.udpPassthrough')}</option>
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
                    className="rounded bg-surface-tertiary border-border-secondary" /><span className="text-sm text-content-secondary">{t('containers:entryPoints.proxyProtocol')}</span>
                </label>
              </div>
              {(epFormData.routingMode === 'HTTP' || epFormData.routingMode === 'HTTPS') && (
                <div>
                  <label className="block text-sm text-content-secondary mb-1">{t('containers:entryPoints.timeouts')}</label>
                  <div className="grid grid-cols-3 gap-4">
                    {([
                      ['readTimeoutSec', t('containers:entryPoints.readTimeout')],
                      ['writeTimeoutSec', t('containers:entryPoints.writeTimeout')],
                      ['idleTimeoutSec', t('containers:entryPoints.idleTimeout')],
                    ] as const).map(([key, label]) => (
                      <div key={key}>
                        <label className="block text-xs text-content-muted mb-1">{label}</label>
                        <input type="number" min={0} max={86400} value={epFormData[key]}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEpFormData({ ...epFormData, [key]: e.target.value === '' ? '' : parseInt(e.target.value) })}
                          className={INPUT_CLASS_BARE} />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-content-muted mt-1">{t('containers:entryPoints.timeoutHint')}</p>
                </div>
              )}
              <div className="flex justify-end gap-3">
                <button type="button" onClick={onCancel}
                  className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
                <button type="submit" className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white">
                  {editing ? t('common:update') : t('common:create')}
                </button>
              </div>
            </form>
  );
}
