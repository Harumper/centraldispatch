// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — the WAF is MANAGED HERE, on the Dispatcher's WAF page, domain by domain (the data stays per domain,
 * brique 4): a row per domain of this Dispatcher with its WAF on/off, mode, level and exclusions (WafDomainRow).
 * `?domain=<id>` (the domain view's « Manage on the WAF page ») opens and highlights that row.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { domainApi } from '../../services/api';
import WafDomainRow, { WAF_DETAIL_GRID, type WafDomain } from './WafDomainRow';

/** `eligible`: the WAF sits on the Master → Dispatcher hop — a Dispatcher behind a Master (same guard as the server). */
interface Props { instanceId: string; eligible: boolean; onDirtyChange?: (dirty: boolean) => void; suspended?: boolean }

export default function WafDomainsList({ instanceId, eligible, onDirtyChange, suspended }: Props) {
  const { t } = useTranslation(['waf', 'domains']);
  const [dirtyRows, setDirtyRows] = useState<Set<string>>(new Set());
  useEffect(() => { onDirtyChange?.(dirtyRows.size > 0); }, [dirtyRows, onDirtyChange]);
  const markDirty = (id: string, dirty: boolean) => setDirtyRows((prev) => {
    if (prev.has(id) === dirty) return prev;
    const next = new Set(prev); if (dirty) next.add(id); else next.delete(id);
    return next;
  });
  const [params] = useSearchParams();
  const focus = params.get('domain');
  const domains = useQuery<WafDomain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data) });
  const mine = (domains.data ?? []).filter((d) => d.traefikId === instanceId);
  if (domains.isLoading) return null;
  if (mine.length === 0) return <p className="p-6 text-sm text-content-secondary">{t('waf:domains.none')}</p>;
  return (
    <div className="p-5 space-y-3" data-testid="waf-domains">
      {/* One compact note (the how-to folded under « Learn more »), the table right under it */}
      {eligible ? (
        <div className="text-xs text-content-muted" data-testid="waf-domains-help">
          <span>{t('waf:domains.help')}</span>{' '}
          <details className="inline [&[open]]:block">
            <summary className="inline cursor-pointer text-link hover:text-link-hover">{t('waf:domains.learnMore')}</summary>
            <span className="block mt-1">{t('domains:waf.newDefaults')} {t('waf:domains.lifecycle')}</span>
          </details>
        </div>
      ) : <p className="text-xs text-content-secondary" data-testid="waf-domains-ineligible">{t('domains:waf.needsInternalDispatcher')}</p>}
      <div className="overflow-x-auto"><div className="min-w-[44rem]">
        <div className={`${WAF_DETAIL_GRID} px-3 pb-2 text-xs font-medium text-content-muted uppercase tracking-wide`} data-testid="waf-domains-header">
          <span>{t('waf:overview.columns.domain')}</span>
          <span className="text-center">{t('waf:overview.columns.waf')}</span>
          <span>{t('waf:overview.columns.mode')}</span>
          <span>{t('waf:overview.columns.level')}</span>
          <span>{t('waf:overview.columns.exclusions')}</span>
          <span className="text-right">{t('waf:overview.columns.actions')}</span>
        </div>
        <ul className="space-y-2">
          {mine.map((d) => <WafDomainRow key={d.id} domain={d} instanceId={instanceId} eligible={eligible} focused={d.id === focus} onDirtyChange={markDirty} suspended={suspended} />)}
        </ul>
      </div></div>
    </div>
  );
}
