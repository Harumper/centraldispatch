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
import { useAuthStore } from '../../stores/authStore';
import type { StatsSelection } from './nodeStats';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { containerLinks, canRecreate, flowLinks, type PanelLink } from './panelActions';

const LINK_CLASS = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-surface-tertiary text-content-secondary hover:text-content-primary hover:bg-surface-tertiary/70 transition-colors';

export function ContainerActions({ selection, onRecreate, recreateDisabled = false }: { selection: StatsSelection; onRecreate?: (sel: StatsSelection) => void; recreateDisabled?: boolean }) {
  const { t } = useTranslation(['canvas', 'containers', 'nav']);
  const client = useAuthStore((s) => s.user?.role === 'CLIENT');
  const links = containerLinks(selection);
  if (client) {
    // Delegation: a client's container page, logs and operations all live on « My perimeter ».
    return (
      <div className="border-t border-border p-4" data-testid="panel-actions">
        <Link to="/perimeter" className={LINK_CLASS}><ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />{t('nav:perimeter')}</Link>
      </div>
    );
  }
  return (
    <div className="border-t border-border p-4 space-y-2" data-testid="panel-actions">
      <p className="text-[0.6875rem] uppercase tracking-wide text-content-muted">{t('canvas:actions.title')}</p>
      <div className="flex flex-wrap gap-2">
        <Link to={links.page} className={LINK_CLASS}><ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />{t('canvas:actions.openPage')}</Link>
        <Link to={links.logs} className={LINK_CLASS}><CommandLineIcon className="h-3.5 w-3.5" />{t('canvas:actions.logs')}</Link>
        {canRecreate(selection) && onRecreate && (
          <Gate permission="traefik:deploy">
            <button type="button" onClick={() => onRecreate(selection)} disabled={recreateDisabled} title={t('containers:recreateHint')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-warning-bg text-warning hover:bg-amber-500/30 disabled:opacity-50 transition-colors">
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
  const client = useAuthStore((s) => s.user?.role === 'CLIENT');
  const links = flowLinks(selection);
  if (links.length === 0 || client) return null; // the linked admin pages are not a client's
  return (
    <div className="border-t border-border p-4 space-y-2" data-testid="panel-links">
      <p className="text-[0.6875rem] uppercase tracking-wide text-content-muted">{t('canvas:actions.links')}</p>
      <div className="flex flex-wrap gap-2">
        {links.map(l => { const Icon = LINK_ICON[l.key]; return <Link key={l.key} to={l.href} className={LINK_CLASS}><Icon className="h-3.5 w-3.5" />{t(`canvas:actions.${l.key}`)}</Link>; })}
      </div>
    </div>
  );
}
