// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — one domain of the Dispatcher, edited ON THE WAF PAGE: the quick controls (WafDomainQuickControls,
 * shared with the overview: on/off, mode, level — one Save, one hot reload) and its own path exclusions
 * (WafExclusionsPanel, loaded from GET /domains/:id/waf only when opened). Every write is the per-domain route.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { domainApi } from '../../services/api';
import { describeWafError, notifyWafReconcile, useDomainWafRefresh } from '../../hooks/useDomainWafSave';
import WafDomainQuickControls from './WafDomainQuickControls';
import WafExclusionsPanel from '../containers/WafExclusionsPanel';
import type { Domain, WafExclusion } from '../../types';

export type WafDomain = Domain & { wafExclusions?: unknown[] };

interface Props { domain: WafDomain; instanceId: string; eligible: boolean; focused: boolean; onDirtyChange?: (id: string, dirty: boolean) => void }

export default function WafDomainRow({ domain, instanceId, eligible, focused, onDirtyChange }: Props) {
  const { t } = useTranslation(['waf', 'domains', 'common']);
  const refresh = useDomainWafRefresh(domain.id, instanceId);
  const [open, setOpen] = useState(focused);
  const [opened, setOpened] = useState(focused); // once opened, the editor stays mounted (hidden): unsaved edits survive a collapse
  const [dirty, setDirty] = useState({ quick: false, exclusions: false });
  useEffect(() => { if (open) setOpened(true); }, [open]);
  useEffect(() => { onDirtyChange?.(domain.id, dirty.quick || dirty.exclusions); }, [dirty, domain.id, onDirtyChange]);
  const onQuickDirty = useCallback((quick: boolean) => setDirty((d) => (d.quick === quick ? d : { ...d, quick })), []);
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => { if (focused) rowRef.current?.scrollIntoView?.({ block: 'center' }); }, [focused]);
  const on = !!domain.wafEnabled;
  const waf = useQuery<{ wafExclusions: WafExclusion[] }>({ queryKey: ['domain-waf', domain.id], queryFn: () => domainApi.getWaf(domain.id).then((r) => r.data), enabled: on && opened });
  // Hidden from a delegated client (scopeRedact): no count then, never a guessed « 0 ».
  const known = domain.wafExclusions ?? waf.data?.wafExclusions;

  return (
    <li ref={rowRef} id={`waf-domain-${domain.id}`} data-testid="waf-domain-row" data-focused={focused || undefined}
      className={`py-3 space-y-2 ${focused ? 'rounded-lg ring-2 ring-primary-500/60 px-3' : ''}`}>
      <div className="flex flex-wrap items-start gap-3">
        <Link to={`/domains/${domain.id}`} className="text-sm text-content-primary hover:text-link-hover min-w-[12rem] flex-1 pt-1">{domain.name}</Link>
        <WafDomainQuickControls domain={domain} instanceId={instanceId} eligible={eligible} onDirtyChange={onQuickDirty} />
        {on && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="waf-domain-exclusions-toggle"
            className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover pt-0.5">
            {open ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}
            {known ? t('waf:domains.exclusions', { count: known.length }) : t('waf:domains.exclusionsLabel')}
          </button>
        )}
      </div>
      {on && opened && (
        <div hidden={!open} className="rounded-xl border border-border" data-testid="waf-domain-exclusions">
          {waf.data
            ? <WafExclusionsPanel initial={waf.data.wafExclusions ?? []} enabled={on} save={(wafExclusions) => domainApi.setWaf(domain.id, { wafExclusions }).then((r) => { notifyWafReconcile(r, t); return r; })}
              describeError={(e) => describeWafError(e, t)} onRefresh={refresh} onDirtyChange={(exclusions) => setDirty((d) => (d.exclusions === exclusions ? d : { ...d, exclusions }))} />
            : <p className="p-4 text-sm text-content-muted">{t('common:loading')}</p>}
        </div>
      )}
    </li>
  );
}
