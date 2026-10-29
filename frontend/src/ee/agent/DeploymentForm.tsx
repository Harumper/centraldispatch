// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4b — a deployment of an agent: the names (inside its perimeter), where it installs the
 * certificate and key, how its service picks them up (a reload STRATEGY, never a shell), the service
 * it serves. The server validates (paths, targets, perimeter) and says why it refuses.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { serviceApi } from '../../services/api';
import type { AgentDeployment, DeploymentInput, ReloadKind } from './agentApi';

const KINDS: ReloadKind[] = ['NONE', 'DOCKER_SIGNAL', 'DOCKER_RESTART', 'SYSTEMD_RELOAD', 'SYSTEMD_RESTART', 'COMMAND'];
const input = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

const initial = (d?: AgentDeployment, names?: string[]) => ({
  names: d?.names.join(', ') ?? names?.join(', ') ?? '', certPath: d?.certPath ?? '', keyPath: d?.keyPath ?? '', reloadKind: (d?.reloadKind ?? 'NONE') as ReloadKind,
  reloadTarget: d?.reloadTarget ?? '', reloadArgs: (d?.reloadArgs ?? []).join(' '), checkAddress: d?.checkAddress ?? '', serviceId: d?.serviceId ?? '',
});

/**
 * `initialNames`: a new deployment's names prefilled (lot T3.2: the domain it is attached from). `embedded`: rendered
 * inside another form (the domain's Termination tab) — a <div> and a plain button, never a nested <form> whose submit
 * would reach the outer one.
 */
export default function DeploymentForm({ deployment, initialNames, embedded, busy, onSubmit, onCancel }: { deployment?: AgentDeployment; initialNames?: string[]; embedded?: boolean; busy: boolean; onSubmit: (d: DeploymentInput) => void; onCancel: () => void }) {
  const { t } = useTranslation('agent');
  const [formData, setFormData] = useState(() => initial(deployment, initialNames));
  const { data: services } = useQuery({ queryKey: ['services', 'names'], queryFn: () => serviceApi.getServices().then((r) => (r.data as Array<{ id: string; name: string }>).map((s) => ({ id: s.id, name: s.name }))) });
  const set = (k: keyof typeof formData) => (e: { target: { value: string } }) => setFormData((f) => ({ ...f, [k]: e.target.value }));
  const needsTarget = formData.reloadKind.startsWith('DOCKER_') || formData.reloadKind.startsWith('SYSTEMD_');
  const submit = () => onSubmit({
    names: formData.names.split(/[\s,]+/).filter(Boolean), certPath: formData.certPath.trim(), keyPath: formData.keyPath.trim(), reloadKind: formData.reloadKind,
    reloadTarget: needsTarget ? formData.reloadTarget.trim() || null : null, reloadArgs: formData.reloadKind === 'COMMAND' ? formData.reloadArgs.split(/\s+/).filter(Boolean) : undefined,
    checkAddress: formData.checkAddress.trim() || null, serviceId: formData.serviceId || null,
  });
  return (
    <Wrap embedded={embedded} onSubmit={submit}>
      <label className="text-xs text-content-secondary sm:col-span-2">{t('deployment.names')}<input className={input} value={formData.names} onChange={set('names')} placeholder="app.example.net" /></label>
      <label className="text-xs text-content-secondary">{t('deployment.certPath')}<input className={input} value={formData.certPath} onChange={set('certPath')} placeholder="/etc/ssl/app.crt" /></label>
      <label className="text-xs text-content-secondary">{t('deployment.keyPath')}<input className={input} value={formData.keyPath} onChange={set('keyPath')} placeholder="/etc/ssl/app.key" /></label>
      <label className="text-xs text-content-secondary">{t('deployment.reloadKind')}
        <select className={input} value={formData.reloadKind} onChange={set('reloadKind')}>{KINDS.map((k) => <option key={k} value={k}>{t(`reload.${k}`)}</option>)}</select>
      </label>
      {needsTarget && <label className="text-xs text-content-secondary">{t(formData.reloadKind.startsWith('DOCKER_') ? 'deployment.container' : 'deployment.unit')}<input className={input} value={formData.reloadTarget} onChange={set('reloadTarget')} /></label>}
      {formData.reloadKind === 'COMMAND' && <label className="text-xs text-content-secondary">{t('deployment.command')}<input className={input} value={formData.reloadArgs} onChange={set('reloadArgs')} placeholder="/usr/local/bin/reload-app" /></label>}
      <label className="text-xs text-content-secondary">{t('deployment.checkAddress')}<input className={input} value={formData.checkAddress} onChange={set('checkAddress')} placeholder="127.0.0.1:443" /></label>
      <label className="text-xs text-content-secondary">{t('deployment.service')}
        <select className={input} value={formData.serviceId} onChange={set('serviceId')}>
          <option value="">{t('deployment.noService')}</option>
          {(services ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button type={embedded ? 'button' : 'submit'} onClick={embedded ? submit : undefined} disabled={busy || !formData.names.trim() || !formData.certPath || !formData.keyPath} className="px-4 py-2 bg-primary-700 rounded-lg hover:bg-primary-800 transition-colors text-white text-sm disabled:opacity-50">{t('deployment.save')}</button>
        <button type="button" onClick={onCancel} className="px-4 py-2 bg-surface-secondary rounded-lg text-content-primary text-sm">{t('perimeter.cancel')}</button>
      </div>
    </Wrap>
  );
}

const WRAP = 'p-4 rounded-lg bg-surface-tertiary/60 grid grid-cols-1 sm:grid-cols-2 gap-3';
function Wrap({ embedded, onSubmit, children }: { embedded?: boolean; onSubmit: () => void; children: React.ReactNode }) {
  if (embedded) return <div className={WRAP} data-testid="deployment-form">{children}</div>;
  return <form className={WRAP} data-testid="deployment-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;
}
