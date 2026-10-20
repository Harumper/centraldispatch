// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowPathIcon, ShieldCheckIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../../services/api';
import { parseWafEvents } from './wafLogParser';
import WafEventsSummary from './WafEventsSummary';
import WafEventCard from './WafEventCard';
import type { AxiosResponse } from 'axios';

const FETCH_LINES = 200; // server-side docker tail — one JSON transaction per line
const MAX_EVENTS = 100;  // rendered events cap, newest first

interface WafEventsLogProps {
  instanceId: string;
  /** Fill the page (DetailLayout `fill`): the lists scroll inside instead of a fixed max height. */
  fill?: boolean;
}

/**
 * ModSecurity events viewer (C7 v2) — parses the JSON audit log (one
 * transaction per line, verified on the real image), with severity/rule
 * counters to guide exclusion calibration and an expandable detail per event.
 * SECURITY: log content is attacker-controlled (logged XSS/SQLi payloads) —
 * everything is rendered as React text nodes (auto-escaped), NEVER as HTML.
 */
export default function WafEventsLog({ instanceId, fill }: WafEventsLogProps) {
  const { t } = useTranslation('waf');
  const scroll = fill ? 'flex-1 min-h-0' : 'max-h-96';
  const [showRaw, setShowRaw] = useState(false);

  const logsQuery = useQuery({
    queryKey: ['waf-logs', instanceId],
    queryFn: () => traefikApi.getWafLogs(instanceId, FETCH_LINES)
      .then((res: AxiosResponse<{ logs: string; error?: string }>) => res.data),
  });

  const raw = logsQuery.data?.logs ?? '';
  const events = parseWafEvents(raw).slice(-MAX_EVENTS).reverse(); // newest first

  return (
    <div className={`bg-surface-secondary rounded-xl border border-border overflow-hidden${fill ? ' flex-1 min-h-[24rem] flex flex-col' : ''}`} data-testid="waf-events-viewer">
      <div className="p-4 border-b border-border/50 flex items-center justify-between shrink-0">
        <h3 className="text-sm font-medium text-content-secondary flex items-center gap-2">
          <ShieldExclamationIcon className="h-4 w-4 text-amber-400" />
          {t('events.title')}
          {events.length > 0 && <span className="text-xs badge-warning px-1.5 py-0.5 rounded">{events.length}</span>}
        </h3>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowRaw(v => !v)}
            className="text-xs text-content-secondary hover:text-content-primary px-2 py-1 rounded hover:bg-surface-tertiary">
            {showRaw ? t('events.hideRaw') : t('events.showRaw')}
          </button>
          <button onClick={() => logsQuery.refetch()} disabled={logsQuery.isFetching}
            className="flex items-center gap-1.5 text-xs text-content-secondary hover:text-content-primary px-2 py-1 rounded hover:bg-surface-tertiary disabled:opacity-50">
            <ArrowPathIcon className={`h-3.5 w-3.5 ${logsQuery.isFetching ? 'animate-spin' : ''}`} />
            {t('events.refresh')}
          </button>
        </div>
      </div>

      <div className={`p-4${fill ? ' flex-1 min-h-0 flex flex-col' : ''}`}>
        {logsQuery.isLoading ? (
          <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-primary-500" /></div>
        ) : logsQuery.isError || logsQuery.data?.error ? (
          <p className="text-sm text-orange-400 py-4 text-center">{t('events.fetchError')}</p>
        ) : showRaw ? (
          // React escapes text nodes — attack payloads render as inert text.
          <pre className={`text-xs text-content-secondary font-mono whitespace-pre-wrap break-all ${scroll} overflow-y-auto bg-surface-tertiary rounded-lg p-3`}>{raw || t('events.rawEmpty')}</pre>
        ) : events.length === 0 ? (
          <div className="text-center py-8">
            <ShieldCheckIcon className="h-10 w-10 text-green-500/60 mx-auto mb-2" />
            <p className="text-sm text-content-secondary">{t('events.empty')}</p>
            <p className="text-xs text-content-muted mt-1">{t('events.emptyHint', { count: FETCH_LINES })}</p>
          </div>
        ) : (
          <>
            <WafEventsSummary events={events} />
            <div className={`space-y-2 ${scroll} overflow-y-auto`}>
              {events.map((ev, i) => <WafEventCard key={ev.uniqueId ?? i} event={ev} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
