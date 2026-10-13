// SPDX-License-Identifier: AGPL-3.0-or-later
/** Part B — detail window of the CA node: the ACME directory cd-certs issues from, its host, how it is reached. */
import { useTranslation } from 'react-i18next';
import { XMarkIcon, CloudIcon } from '@heroicons/react/24/outline';
import CanvasWindow from './CanvasWindow';
import { caKind } from '../../lib/caKind';

const ROW = 'bg-surface-tertiary/50 rounded p-2 flex items-start justify-between gap-3 text-xs';

export default function CaPopover({ windowId, directory, onClose }: { windowId: string; directory: string | null; onClose: () => void }) {
  const { t } = useTranslation(['canvas']);
  const host = (() => { try { return directory ? new URL(directory).host : null; } catch { return null; } })();
  return (
    <CanvasWindow windowId={windowId} label={t(`canvas:certLayer.ca.${caKind(directory)}`)} testId="ca-popover" header={(
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><CloudIcon className="h-3.5 w-3.5" />{t('canvas:certLayer.popover.caTitle')}</p>
          <h3 className="text-content-primary font-semibold">{t(`canvas:certLayer.ca.${caKind(directory)}`)}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
    )}>
      <div className="p-3 space-y-1.5 text-sm">
        <div className={ROW} data-testid="ca-directory"><span className="text-content-secondary">{t('canvas:certLayer.popover.directory')}</span><span className="text-content-primary text-right [overflow-wrap:anywhere]">{directory ?? '—'}</span></div>
        <div className={ROW} data-testid="ca-host"><span className="text-content-secondary">{t('canvas:certLayer.popover.host')}</span><span className="text-content-primary">{host ?? '—'}</span></div>
        <p className="text-xs text-content-muted">{t('canvas:certLayer.ca.how')}</p>
      </div>
    </CanvasWindow>
  );
}
