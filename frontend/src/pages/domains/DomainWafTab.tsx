// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 4 — the WAF of THIS domain: on/off, mode, paranoia level and its own path exclusions, applied on the
 * domain's Host (and sub-names) by its Dispatcher's WAF container. The container follows the domains (created with the
 * first WAF domain, removed after the last); image, versions and events stay on the Dispatcher's WAF page.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { domainApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import WafExclusionsPanel from '../containers/WafExclusionsPanel';
import type { Domain, WafExclusion, WafLevel, WafMode } from '../../types';

interface DomainWaf { wafEnabled: boolean; wafMode: WafMode; wafLevel: WafLevel; wafExclusions: WafExclusion[]; traefik: { id: string; name: string; role: string; parentId: string | null; wafContainerName: string | null } | null }
const LEVELS: WafLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'PARANOID'];
const LEVEL_KEY: Record<WafLevel, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };
const SELECT = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm disabled:opacity-50';
const KNOWN = ['WAF_TERMINATION_CONFLICT', 'WAF_DOMAIN_TERMINATES', 'WAF_NEEDS_INTERNAL_DISPATCHER', 'WAF_NOT_APPLIED'];

export default function DomainWafTab({ domain }: { domain: Domain }) {
  const { t } = useTranslation(['domains', 'containers', 'common']);
  const queryClient = useQueryClient();
  const waf = useQuery<DomainWaf>({ queryKey: ['domain-waf', domain.id], queryFn: () => domainApi.getWaf(domain.id).then((r) => r.data) });
  const [mode, setMode] = useState<WafMode>('DETECT');
  const [level, setLevel] = useState<WafLevel>('LOW');
  useEffect(() => { if (waf.data) { setMode(waf.data.wafMode); setLevel(waf.data.wafLevel); } }, [waf.data]);

  const refresh = () => { for (const k of [['domain-waf', domain.id], ['domain', domain.id], ['traefik-instances'], ['domains']]) queryClient.invalidateQueries({ queryKey: k }); };
  const save = useMutation({
    mutationFn: (data: Partial<Pick<DomainWaf, 'wafEnabled' | 'wafMode' | 'wafLevel'>>) => domainApi.setWaf(domain.id, data),
    onSuccess: () => { toast.success(t('domains:waf.saved')); refresh(); },
    onError: (e: unknown) => {
      const body = (e as { response?: { data?: { code?: string; domains?: string[] } } }).response?.data;
      if (body?.code && KNOWN.includes(body.code)) toast.error(t(`domains:waf.errors.${body.code}`, { domains: body.domains?.join(', ') ?? '' }), { duration: 10_000 });
      else toast.error(getApiErrorMessage(e, t('domains:waf.failed')));
      refresh();
    },
  });

  if (waf.isLoading || !waf.data) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  const d = waf.data;
  const eligible = d.traefik?.role === 'DISPATCHER' && !!d.traefik.parentId;
  const terminates = domain.tlsTermination === 'DISPATCHER' || domain.tlsTerminationActive === 'DISPATCHER';
  const changed = mode !== d.wafMode || level !== d.wafLevel;

  return (
    <div className="space-y-6" data-testid="domain-waf">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-content-primary">{t('domains:waf.title')}</h4>
            <p className="text-xs text-content-muted">{t('domains:waf.scope')}</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-content-primary">
            <input type="checkbox" checked={d.wafEnabled} disabled={!eligible || (terminates && !d.wafEnabled) || save.isPending} data-testid="domain-waf-toggle"
              onChange={(e) => save.mutate({ wafEnabled: e.target.checked })} className="rounded border-border-secondary" />
            {d.wafEnabled ? t('containers:waf.statusRunning') : t('domains:waf.off')}
          </label>
        </div>
        {!eligible && <p className="text-xs text-content-secondary" data-testid="domain-waf-ineligible">{t('domains:waf.needsInternalDispatcher')}</p>}
        {eligible && terminates && <p className="text-xs text-warning" data-testid="domain-waf-terminates">{t('domains:waf.terminates')}</p>}
        {eligible && !d.wafEnabled && <p className="text-xs text-content-muted">{t('domains:waf.newDefaults')}</p>}
      </section>

      {d.wafEnabled && (
        <section className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-xs text-content-muted">{t('containers:waf.mode')}</span>
              <select className={SELECT} value={mode} onChange={(e) => setMode(e.target.value as WafMode)} data-testid="domain-waf-mode">
                <option value="DETECT">{t('containers:form.wafModeDetect')}</option>
                <option value="BLOCK">{t('containers:form.wafModeBlock')}</option>
              </select>
              <span className="block text-xs text-content-muted">{mode === 'BLOCK' ? t('containers:waf.blockHint') : t('containers:waf.detectHint')}</span>
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-content-muted">{t('containers:waf.paranoiaLevel')}</span>
              <select className={SELECT} value={level} onChange={(e) => setLevel(e.target.value as WafLevel)} data-testid="domain-waf-level">
                {LEVELS.map((l) => <option key={l} value={l}>{t(`containers:form.${LEVEL_KEY[l]}`)}</option>)}
              </select>
            </label>
          </div>
          <div className="flex justify-end">
            <button type="button" disabled={!changed || save.isPending} onClick={() => save.mutate({ wafMode: mode, wafLevel: level })}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm disabled:opacity-50" data-testid="domain-waf-save">
              {save.isPending ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </section>
      )}

      {d.wafEnabled && (
        <section className="rounded-xl border border-border">
          <WafExclusionsPanel initial={d.wafExclusions ?? []} enabled={d.wafEnabled} save={(wafExclusions) => domainApi.setWaf(domain.id, { wafExclusions })} onRefresh={refresh} />
        </section>
      )}

      {d.traefik && eligible && (
        <Link to={`/waf/${d.traefik.id}`} className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover">
          {t('domains:waf.containerPage', { name: d.traefik.name })} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
