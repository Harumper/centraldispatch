// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive, actionable panel — the action bar at the bottom of the side panels.
 * Container panel: open the page, open the logs, Recreate (B4 action, gated by traefik:deploy,
 * Traefik containers only). Flow panel: contextual links only (a flow is not an entity).
 * Navigation is plain <Link>s; the Recreate flow itself (confirm → job → progress modal) is
 * owned by the canvas through `onRecreate`.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon, CommandLineIcon, ArrowPathIcon, GlobeAltIcon, ServerIcon, CubeIcon } from '@heroicons/react/24/outline';
import Gate from '../../components/Gate';
import type { StatsSelection } from './nodeStats';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { containerLinks, canRecreate, flowLinks, type PanelLink } from './panelActions';

const LINK_CLASS = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-surface-tertiary text-content-secondary hover:text-content-primary hover:bg-surface-tertiary/70 transition-colors';

export function ContainerActions({ selection, onRecreate, recreateDisabled = false }: { selection: StatsSelection; onRecreate?: (sel: StatsSelection) => void; recreateDisabled?: boolean }) {
  const { t } = useTranslation(['canvas', 'containers']);
  const links = containerLinks(selection);
  return (
    <div className="border-t border-border p-4 space-y-2" data-testid="panel-actions">
      <p className="text-[11px] uppercase tracking-wide text-content-muted">{t('canvas:actions.title')}</p>
      <div className="flex flex-wrap gap-2">
        <Link to={links.page} className={LINK_CLASS}><ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />{t('canvas:actions.openPage')}</Link>
        <Link to={links.logs} className={LINK_CLASS}><CommandLineIcon className="h-3.5 w-3.5" />{t('canvas:actions.logs')}</Link>
        {canRecreate(selection) && onRecreate && (
          <Gate permission="traefik:deploy">
            <button type="button" onClick={() => onRecreate(selection)} disabled={recreateDisabled} title={t('containers:recreateHint')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 disabled:opacity-50 transition-colors">
              <ArrowPathIcon className="h-3.5 w-3.5" />{t('containers:recreate')}
            </button>
          </Gate>
        )}
      </div>
    </div>
  );
}

const LINK_ICON: Record<PanelLink['key'], typeof GlobeAltIcon> = { domain: GlobeAltIcon, service: CubeIcon, instance: ServerIcon, logs: CommandLineIcon };

export function FlowLinks({ selection }: { selection: EdgeFlowSelection }) {
  const { t } = useTranslation(['canvas']);
  const links = flowLinks(selection);
  if (links.length === 0) return null;
  return (
    <div className="border-t border-border p-4 space-y-2" data-testid="panel-links">
      <p className="text-[11px] uppercase tracking-wide text-content-muted">{t('canvas:actions.links')}</p>
      <div className="flex flex-wrap gap-2">
        {links.map(l => { const Icon = LINK_ICON[l.key]; return <Link key={l.key} to={l.href} className={LINK_CLASS}><Icon className="h-3.5 w-3.5" />{t(`canvas:actions.${l.key}`)}</Link>; })}
      </div>
    </div>
  );
}
