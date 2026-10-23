// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — one domain of the Dispatcher in its WAF page's Domains tab: the SAME line as the overview
 * (WafDomainCells: amber switch, mode / level dropdowns, one Save = one PUT = one hot reload), plus its own path
 * exclusions under the line (WafExclusionsPanel, loaded from GET /domains/:id/waf, spanning the line). Lot D: the
 * exclusions are OPEN by default and stay so (no collapse — a folded panel left the page looking empty); EXCLUSIONS
 * says their count. `?domain=` highlights the line.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { domainApi } from '../../services/api';
import { describeWafError, notifyWafReconcile, useDomainWafRefresh } from '../../hooks/useDomainWafSave';
import WafDomainCells from './WafDomainCells';
import WafExclusionsPanel from '../containers/WafExclusionsPanel';
import type { Domain, WafExclusion } from '../../types';

export type WafDomain = Domain & { wafExclusions?: unknown[] };
/** DOMAIN · WAF · MODE · LEVEL · EXCLUSIONS · ACTIONS — the overview's widths for the shared cells, in rem. */
export const WAF_DETAIL_GRID = 'grid grid-cols-[minmax(0,2fr)_5rem_6.875rem_8.125rem_minmax(0,1fr)_8.125rem] gap-3';

interface Props { domain: WafDomain; instanceId: string; eligible: boolean; focused: boolean; onDirtyChange?: (id: string, dirty: boolean) => void; suspended?: boolean }

export default function WafDomainRow({ domain, instanceId, eligible, focused, onDirtyChange, suspended }: Props) {
  const { t } = useTranslation(['waf', 'domains', 'common']);
  const refresh = useDomainWafRefresh(domain.id, instanceId);
  const [dirty, setDirty] = useState({ quick: false, exclusions: false });
  useEffect(() => { onDirtyChange?.(domain.id, dirty.quick || dirty.exclusions); }, [dirty, domain.id, onDirtyChange]);
  const onQuickDirty = useCallback((quick: boolean) => setDirty((d) => (d.quick === quick ? d : { ...d, quick })), []);
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => { if (focused) rowRef.current?.scrollIntoView?.({ block: 'center' }); }, [focused]);
  const on = !!domain.wafEnabled;
  const waf = useQuery<{ wafExclusions: WafExclusion[] }>({ queryKey: ['domain-waf', domain.id], queryFn: () => domainApi.getWaf(domain.id).then((r) => r.data), enabled: on });
  // Hidden from a delegated client (scopeRedact): no count then, never a guessed « 0 ».
  const known = domain.wafExclusions ?? waf.data?.wafExclusions;

  const exclusionsCell = (
    <span className="pt-0.5 min-w-0" data-col="exclusions">
      {on
        ? <span className="text-xs text-content-secondary" data-testid="waf-domain-exclusions-count">{known ? t('waf:domains.exclusions', { count: known.length }) : t('waf:domains.exclusionsLabel')}</span>
        : <span className="text-xs text-content-muted">—</span>}
    </span>
  );
  const exclusionsPanel = on && (
    <div className="col-span-full mt-2 rounded-xl border border-border" data-testid="waf-domain-exclusions">
      {waf.data
        ? <WafExclusionsPanel initial={waf.data.wafExclusions ?? []} enabled={on} save={(wafExclusions) => domainApi.setWaf(domain.id, { wafExclusions }).then((r) => { notifyWafReconcile(r, t); return r; })}
          describeError={(e) => describeWafError(e, t)} onRefresh={refresh} onDirtyChange={(exclusions) => setDirty((d) => (d.exclusions === exclusions ? d : { ...d, exclusions }))} />
        : <p className="p-4 text-sm text-content-muted">{t('common:loading')}</p>}
    </div>
  );

  return (
    <WafDomainCells grid={WAF_DETAIL_GRID} domain={domain} instanceId={instanceId} eligible={eligible} onDirtyChange={onQuickDirty} suspended={suspended}
      testId="waf-domain-row" id={`waf-domain-${domain.id}`} liRef={rowRef} focused={focused}
      className={`rounded-lg border border-border bg-surface-tertiary/40 px-3 py-3 ${focused ? 'ring-2 ring-primary-500/60' : ''}`} // lot D: a card per line, the overview's family
      name={<Link to={`/domains/${domain.id}`} className="hover:text-link-hover">{domain.name}</Link>}
      middle={exclusionsCell} below={exclusionsPanel} />
  );
}
