// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot passthrough P4 (option (ii), JS) — « On the backend (passthrough) », a section of the Termination block, PER HOST:
 * the backend ends this host's public TLS, CD passes the encrypted stream by SNI (decided on Master or Dispatcher in Q1 —
 * the flag is ADDED to it, never a value of the termination). Shown once an agent is attached to the domain (Q2); each
 * host describes itself: its switch is on only when the matrix lets it (GET …/passthrough), else greyed WITH its reasons
 * — turning one off is always allowed. A switch saves AT ONCE (PUT …/passthrough), outside the page's save bar, like the
 * Q2 attachments. A host in passthrough says what becomes moot for it — error pages, HTTP health, www/apex for the apex
 * or www — with a link to where each lives (never disabled there: a route or a service may serve mixed hosts). Admin only.
 */
import { Link } from 'react-router-dom';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { getApiErrorMessage } from '../../lib/apiError';
import { agentApi, type PassthroughState } from './agentApi';
import { useDomainCoverage } from './useDomainCoverage';

export interface PassthroughRoute { id: string; type: string; subdomain: string; pathPrefix?: string | null; serviceId?: string | null; enabled?: boolean }
interface Props { domainId: string; domainName: string; routes: PassthroughRoute[] }
const key = (routeId: string) => ['agent-passthrough', routeId] as const;
const LINK = 'text-link hover:text-link-hover underline';

function Moot({ route, domainId }: { route: PassthroughRoute; domainId: string }) {
  const { t } = useTranslation('agent');
  const svc = route.serviceId;
  return (
    <p className="text-xs text-content-muted" data-testid="passthrough-moot">
      {t('passthrough.moot')}{' '}
      {svc && <><Link to={`/services/${svc}?tab=routes`} className={LINK} data-testid="passthrough-moot-errors">{t('passthrough.errorPages')}</Link>{' · '}
        <Link to={`/services/${svc}?tab=general`} className={LINK} data-testid="passthrough-moot-health">{t('passthrough.health')}</Link></>}
      {(route.subdomain === '@' || route.subdomain === 'www') && <>{' · '}<Link to={`/certificates/domain/${domainId}?tab=protections`} className={LINK} data-testid="passthrough-moot-www">{t('passthrough.www')}</Link></>}
    </p>
  );
}

function HostRow({ route, domainId, domainName, state }: { route: PassthroughRoute; domainId: string; domainName: string; state?: PassthroughState }) {
  const { t } = useTranslation('agent');
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (enabled: boolean) => agentApi.setPassthrough(route.id, enabled),
    onSuccess: (out) => { toast.success(t(out.tlsPassthrough ? 'passthrough.on' : 'passthrough.off')); qc.invalidateQueries({ queryKey: key(route.id) }); },
    onError: (e) => { toast.error(getApiErrorMessage(e, t('errors.generic'))); qc.invalidateQueries({ queryKey: key(route.id) }); },
  });
  const host = `${route.subdomain === '@' ? domainName : `${route.subdomain}.${domainName}`}${route.pathPrefix ?? ''}`;
  const on = !!state?.tlsPassthrough;
  const blockers = state?.blockers ?? [];
  const disabled = !state || set.isPending || (!on && blockers.length > 0); // turning off: always allowed
  return (
    <li className="space-y-1 py-2" data-testid="passthrough-host" data-host={host}>
      <label className={`flex items-center gap-3 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => set.mutate(e.target.checked)} aria-label={host}
          className="rounded text-primary-500 focus:ring-primary-500" data-testid="passthrough-switch" />
        <span className="font-mono text-sm text-content-primary break-all">{host}</span>
        {on && <span className="text-xs px-2 py-0.5 rounded badge-info" data-testid="passthrough-on">{t('passthrough.badge')}</span>}
      </label>
      {!on && blockers.length > 0 && (
        <ul className="ml-7 list-disc pl-4 text-xs text-warning" data-testid="passthrough-reasons">
          {blockers.map((b) => <li key={b} data-blocker={b}>{t(`passthrough.blocker.${b}`)}</li>)}
        </ul>
      )}
      {on && <div className="ml-7"><Moot route={route} domainId={domainId} /></div>}
    </li>
  );
}

export default function HostPassthrough({ domainId, domainName, routes }: Props) {
  const { t } = useTranslation('agent');
  const covering = useDomainCoverage(domainId);
  const hosts = routes.filter((r) => r.type === 'HTTP' && r.enabled !== false);
  const states = useQueries({ queries: hosts.map((r) => ({ queryKey: key(r.id), queryFn: () => agentApi.passthrough(r.id), enabled: covering.length > 0 })) });
  if (covering.length === 0) return null; // the base prerequisite: an agent attached to the domain (Q2)
  return (
    <div className="space-y-2" data-testid="termination-passthrough-block">
      <h5 className="text-sm font-medium text-content-primary">{t('passthrough.title')}</h5>
      <p className="text-xs text-content-muted">{t('passthrough.help')}</p>
      {hosts.length === 0 ? <p className="text-xs text-content-muted" data-testid="passthrough-no-host">{t('passthrough.noHost')}</p> : (
        <ul className="divide-y divide-border/50 rounded-lg border border-border bg-surface-tertiary/50 px-4" data-testid="passthrough-hosts">
          {hosts.map((r, i) => <HostRow key={r.id} route={r} domainId={domainId} domainName={domainName} state={states[i]?.data} />)}
        </ul>
      )}
    </div>
  );
}
