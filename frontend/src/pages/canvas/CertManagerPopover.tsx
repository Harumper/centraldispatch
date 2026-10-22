// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Part B — detail window of the cd-certs node (certificate layer): the certificate engine, read only —
 * its image and container state, its role, its state (active / idle / not responding) and heartbeat,
 * what it serves to (each Master's tls.yml), the renewals failing, the jobs queued; a link to the
 * cert-manager section. The same status the layer already reads (no extra probe).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { XMarkIcon, ShieldCheckIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import CanvasWindow from './CanvasWindow';
import { certManagerApi } from '../../services/api';
import { formatDateTime } from '../../utils/formatDate';
import { certSettingsPath } from '../../lib/settingsSections';

const ROW = 'bg-surface-tertiary/50 rounded p-2 flex items-start justify-between gap-3 text-xs';

export default function CertManagerPopover({ windowId, onClose }: { windowId: string; onClose: () => void }) {
  const { t } = useTranslation(['canvas']);
  const { data } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, refetchInterval: 60_000 });
  const h = data?.state?.summary;
  const state = !data?.alive ? 'down' : data.state?.active ? 'active' : 'inert';
  const served = Object.entries(h?.servedByMaster ?? {});
  const row = (label: string, value: React.ReactNode, testId?: string) => (
    <div className={ROW} data-testid={testId}><span className="text-content-secondary">{label}</span><span className="text-content-primary text-right [overflow-wrap:anywhere]">{value}</span></div>
  );
  return (
    <CanvasWindow windowId={windowId} label="cd-certs" testId="cert-manager-popover" header={(
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><ShieldCheckIcon className="h-3.5 w-3.5" />{t('canvas:certLayer.node.role')}</p>
          <h3 className="text-content-primary font-semibold">cd-certs</h3>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
    )}>
      <div className="p-3 space-y-1.5 text-sm">
        {row(t('canvas:certLayer.popover.state'), t(`canvas:certLayer.node.${state}`), 'cm-state')}
        {row(t('canvas:certLayer.popover.heartbeat'), data?.state ? formatDateTime(data.state.beatAt) : '—')}
        {row(t('canvas:certLayer.popover.image'), data?.container ? `${data.container.image} (${data.container.imageId.replace(/^sha256:/, '').slice(0, 12)})` : '—', 'cm-image')}
        {row(t('canvas:certLayer.popover.container'), data?.container ? `${data.container.state} — ${data.container.status}` : t('canvas:certLayer.popover.noContainer'))}
        {row(t('canvas:certLayer.popover.directory'), h?.directory ?? '—')}
        {row(t('canvas:certLayer.popover.managed'), h ? `${h.valid}/${h.managed}` : '—')}
        {row(t('canvas:certLayer.popover.failing'), String(h?.failing.length ?? 0))}
        {row(t('canvas:certLayer.popover.jobs'), String(h?.pendingJobs ?? 0))}
        {data?.state?.driftReason && <p className="text-xs text-yellow-300 [overflow-wrap:anywhere]" data-testid="cm-drift">{t('canvas:certLayer.popover.drift', { reason: data.state.driftReason })}</p>}
        <p className="text-xs text-content-secondary font-medium pt-1">{t('canvas:certLayer.popover.targets')}</p>
        {served.length === 0 && <p className="text-xs text-content-muted">—</p>}
        <ul className="space-y-1" data-testid="cm-targets">
          {served.map(([master, files]) => <li key={master} className={ROW}><span className="text-content-secondary">{master}</span><span className="text-content-primary">{files === null ? t('canvas:certLayer.popover.noTlsFile') : t('canvas:certLayer.popover.files', { count: files.length })}</span></li>)}
        </ul>
        <Link to={certSettingsPath('engine')} data-testid="cm-open-engine" className="text-xs text-link hover:text-link-hover inline-flex items-center gap-0.5 pt-1">
          {t('canvas:certLayer.popover.open')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
        </Link>
      </div>
    </CanvasWindow>
  );
}
