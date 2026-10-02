// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { LOAD_BALANCER_STRATEGIES, LOAD_BALANCER_STRATEGY_LABELS, type LoadBalancerStrategy } from '../../types/models';
import type { ServiceValues } from '../../lib/serviceFormModel';

interface Props {
  service: ServiceValues;
  setService: (patch: Partial<ServiceValues>) => void;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const checkboxClass = 'rounded bg-surface-tertiary border-border-secondary text-primary-500';

/**
 * Load-balancer settings of the General tab: the display-only `loadBalancer`
 * flag, strategy and sticky sessions. The Traefik health check is NOT here —
 * it is edited once, in the Backends tab, next to the servers it probes.
 */
export default function LoadBalancerFields({ service, setService }: Props) {
  const { t } = useTranslation(['services', 'common']);

  return (
    <div className="space-y-4 pt-4 border-t border-border">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:general.loadBalancer')}</h3>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={service.loadBalancer}
            onChange={e => setService({ loadBalancer: e.target.checked })}
            className={checkboxClass} />
          <span className="text-sm text-content-secondary">{t('common:enabled')}</span>
        </label>
      </div>
      {service.loadBalancer && (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm text-content-secondary mb-1 block">{t('services:general.lbStrategy')}</label>
            <select value={service.lbStrategy} onChange={e => setService({ lbStrategy: e.target.value as LoadBalancerStrategy })} className={inputClass}>
              {LOAD_BALANCER_STRATEGIES.map(s => <option key={s} value={s}>{LOAD_BALANCER_STRATEGY_LABELS[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="text-sm text-content-secondary mb-1 block">{t('services:general.lbCookieName')}</label>
            <input type="text" value={service.lbCookieName} onChange={e => setService({ lbCookieName: e.target.value })} placeholder="traefik_sticky" className={inputClass} />
          </div>
          <label className="flex items-center gap-2 cursor-pointer col-span-2">
            <input type="checkbox" checked={service.lbStickySessions}
              onChange={e => setService({ lbStickySessions: e.target.checked })}
              className={checkboxClass} />
            <span className="text-sm text-content-secondary">{t('services:general.lbStickySessions')}</span>
          </label>
        </div>
      )}
    </div>
  );
}
