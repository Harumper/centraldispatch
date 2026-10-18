// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas — detail window of a clicked DOMAIN node: certificate mode and state (sweep), split-DNS
 * status when the zone is local, route count, then the domain's Traefik metrics (its routers,
 * FlowMetricsBody) and a link to the domain page (the tab that matters, Lot 3 navigation).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { XMarkIcon, GlobeAltIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import CanvasWindow from './CanvasWindow';
import FlowMetricsBody from './FlowMetricsBody';
import type { DomainPopoverData } from './canvasSelection';
import { certDaysLeft, isCertAlert, sslBadgeText } from '../../lib/nodeState';
import { tlsDomainPath } from '../../lib/tlsLinks';

interface Props { selection: DomainPopoverData; windowId: string; onClose: () => void }

const ROW = 'bg-surface-tertiary/50 rounded p-2';
const LABEL = 'text-content-secondary';
const VALUE = 'font-semibold text-sm text-content-primary';

export default function DomainPopover({ selection: d, windowId, onClose }: Props) {
  const { t } = useTranslation(['canvas', 'domains']);
  const days = certDaysLeft(d.certNotAfter);
  const certAlert = isCertAlert(d.certCheckStatus);
  const ssl = sslBadgeText(d.certificateType, d.certMode);
  return (
    <CanvasWindow windowId={windowId} label={t('canvas:entity.domainTitle')} testId="domain-popover" header={(
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><GlobeAltIcon className="h-3.5 w-3.5" />{t('canvas:entity.domainTitle')}</p>
          <h3 className="text-content-primary font-semibold truncate" title={d.name}>{d.name}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
    )}>
      <div className="p-3 space-y-3 text-sm">
        <dl className="grid grid-cols-2 gap-2 text-xs" data-testid="domain-info">
          <div className={ROW}><dt className={LABEL}>{t('canvas:entity.ssl')}</dt><dd className={VALUE}>{ssl ?? '—'}</dd></div>
          <div className={ROW}><dt className={LABEL}>{t('canvas:entity.certState')}</dt>
            <dd className={`${VALUE} ${certAlert || d.certCheckStatus === 'ERROR' ? 'text-warning' : ''}`} title={d.certError ?? undefined}>
              {d.certCheckStatus ?? t('canvas:entity.unchecked')}{days !== null ? ` · ${t('canvas:entity.daysLeft', { count: days })}` : ''}
            </dd></div>
          <div className={ROW}><dt className={LABEL}>{t('canvas:entity.splitDns')}</dt>
            <dd className={`${VALUE} ${d.localZone && d.localCheckStatus && d.localCheckStatus !== 'OK' ? 'text-warning' : ''}`}>{d.localZone ? (d.localCheckStatus ?? t('canvas:entity.unchecked')) : t('canvas:entity.public')}</dd></div>
          <div className={ROW}><dt className={LABEL}>{t('canvas:entity.routes')}</dt>
            <dd className={`${VALUE} ${d.routeCount === 0 ? 'text-warning' : ''}`}>{d.routeCount === undefined ? '—' : d.routeCount === 0 ? t('canvas:entity.noRoute') : d.routeCount}</dd></div>
        </dl>
        <p className="text-xs text-content-secondary">{t('canvas:entity.metrics')}{d.flow ? ` · ${d.flow.instanceName}` : ''}</p>
        <FlowMetricsBody selection={d.flow} />
      </div>
      <div className="border-t border-border p-3" data-testid="panel-links">
        <Link to={d.destination} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-surface-tertiary text-content-secondary hover:text-content-primary transition-colors"><ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />{t('canvas:actions.openPage')}</Link>
        <Link to={tlsDomainPath(d.id)} data-testid="popover-manage-tls" className="ml-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-surface-tertiary text-content-secondary hover:text-content-primary transition-colors"><ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />{t('domains:certificate.manageInTls')}</Link>
      </div>
    </CanvasWindow>
  );
}
