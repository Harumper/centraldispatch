// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — one domain of the Dispatcher, edited ON THE WAF PAGE: WAF on/off, mode, paranoia level and its own
 * path exclusions (WafExclusionsPanel, loaded from GET /domains/:id/waf only when opened). Every control calls the
 * per-domain route of brique 4; the guards (internal Dispatcher, TLS ended at the Dispatcher) disable with the reason.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { domainApi } from '../../services/api';
import { describeWafError, notifyWafReconcile, useDomainWafRefresh, useDomainWafSave } from '../../hooks/useDomainWafSave';
import WafExclusionsPanel from '../containers/WafExclusionsPanel';
import type { Domain, WafExclusion, WafLevel, WafMode } from '../../types';

export type WafDomain = Domain & { wafExclusions?: unknown[] };
const LEVELS: WafLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'PARANOID'];
const LEVEL_KEY: Record<WafLevel, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };
const SELECT = 'px-3 py-1.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm disabled:opacity-50';

interface Props { domain: WafDomain; instanceId: string; eligible: boolean; focused: boolean; onDirtyChange?: (id: string, dirty: boolean) => void }

export default function WafDomainRow({ domain, instanceId, eligible, focused, onDirtyChange }: Props) {
  const { t } = useTranslation(['waf', 'domains', 'containers', 'common']);
  const save = useDomainWafSave(domain.id, instanceId);
  const refresh = useDomainWafRefresh(domain.id, instanceId);
  const [mode, setMode] = useState<WafMode>(domain.wafMode ?? 'DETECT');
  const [level, setLevel] = useState<WafLevel>(domain.wafLevel ?? 'LOW');
  const [open, setOpen] = useState(focused);
  const [opened, setOpened] = useState(focused); // once opened, the editor stays mounted (hidden): unsaved edits survive a collapse
  useEffect(() => { if (open) setOpened(true); }, [open]);
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => { setMode(domain.wafMode ?? 'DETECT'); setLevel(domain.wafLevel ?? 'LOW'); }, [domain.wafMode, domain.wafLevel]);
  useEffect(() => { if (focused) rowRef.current?.scrollIntoView?.({ block: 'center' }); }, [focused]);
  const on = !!domain.wafEnabled;
  const waf = useQuery<{ wafExclusions: WafExclusion[] }>({ queryKey: ['domain-waf', domain.id], queryFn: () => domainApi.getWaf(domain.id).then((r) => r.data), enabled: on && opened });
  const terminates = domain.tlsTermination === 'DISPATCHER' || domain.tlsTerminationActive === 'DISPATCHER';
  const changed = mode !== domain.wafMode || level !== domain.wafLevel;
  // Hidden from a delegated client (scopeRedact): no count then, never a guessed « 0 ».
  const known = domain.wafExclusions ?? waf.data?.wafExclusions;

  return (
    <li ref={rowRef} id={`waf-domain-${domain.id}`} data-testid="waf-domain-row" data-focused={focused || undefined}
      className={`py-3 space-y-2 ${focused ? 'rounded-lg ring-2 ring-primary-500/60 px-3' : ''}`}>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-content-primary min-w-[12rem] flex-1">
          <input type="checkbox" checked={on} disabled={!eligible || (terminates && !on) || save.isPending} data-testid="waf-domain-toggle"
            aria-label={t('waf:domains.toggle', { name: domain.name })} onChange={(e) => save.mutate({ wafEnabled: e.target.checked })} className="rounded border-border-secondary" />
          <Link to={`/domains/${domain.id}`} className="hover:text-link-hover">{domain.name}</Link>
          {!on && <span className="text-xs text-content-muted">{t('waf:domains.off')}</span>}
        </label>
        {on && (<>
          <select className={SELECT} value={mode} onChange={(e) => setMode(e.target.value as WafMode)} aria-label={t('containers:waf.mode')} data-testid="waf-domain-mode">
            <option value="DETECT">{t('containers:form.wafModeDetect')}</option>
            <option value="BLOCK">{t('containers:form.wafModeBlock')}</option>
          </select>
          <select className={SELECT} value={level} onChange={(e) => setLevel(e.target.value as WafLevel)} aria-label={t('containers:waf.paranoiaLevel')} data-testid="waf-domain-level">
            {LEVELS.map((l) => <option key={l} value={l}>{t(`containers:form.${LEVEL_KEY[l]}`)}</option>)}
          </select>
          <button type="button" disabled={!changed || save.isPending} onClick={() => save.mutate({ wafMode: mode, wafLevel: level })} data-testid="waf-domain-save"
            className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm disabled:opacity-50">
            {save.isPending ? t('common:saving') : t('common:save')}
          </button>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="waf-domain-exclusions-toggle"
            className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover">
            {open ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}
            {known ? t('waf:domains.exclusions', { count: known.length }) : t('waf:domains.exclusionsLabel')}
          </button>
        </>)}
      </div>
      {terminates && !on && <p className="text-xs text-warning" data-testid="waf-domain-terminates">{t('domains:waf.terminates')}</p>}
      {on && opened && (
        <div hidden={!open} className="rounded-xl border border-border" data-testid="waf-domain-exclusions">
          {waf.data
            ? <WafExclusionsPanel initial={waf.data.wafExclusions ?? []} enabled={on} save={(wafExclusions) => domainApi.setWaf(domain.id, { wafExclusions }).then((r) => { notifyWafReconcile(r, t); return r; })}
              describeError={(e) => describeWafError(e, t)} onRefresh={refresh} onDirtyChange={(dirty) => onDirtyChange?.(domain.id, dirty)} />
            : <p className="p-4 text-sm text-content-muted">{t('common:loading')}</p>}
        </div>
      )}
    </li>
  );
}
