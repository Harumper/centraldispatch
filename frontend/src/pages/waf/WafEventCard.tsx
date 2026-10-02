// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import type { WafEvent } from './wafLogParser';
import { formatDateTime } from '../../utils/formatDate';

const SEVERITY_CLS: Record<string, string> = {
  CRITICAL: 'text-red-300', ERROR: 'text-orange-300', WARNING: 'text-amber-300', NOTICE: 'text-blue-300',
};

/**
 * One ModSecurity transaction (C7 v2), expandable to the triggering rules
 * with their matched data (the incriminated parameter) — enough detail to
 * decide a SURGICAL exclusion (rule × path/parameter), not a blanket one.
 * SECURITY: uri/data/msg are attacker-controlled — rendered as text nodes only.
 */
export default function WafEventCard({ event }: { event: WafEvent }) {
  const { t } = useTranslation('waf');
  const [open, setOpen] = useState(false);
  const realRules = event.rules.filter(r => !r.isScore);

  return (
    <div className="bg-surface-tertiary rounded-lg text-xs">
      <button onClick={() => setOpen(o => !o)} className="w-full text-left p-3 flex items-start gap-2">
        {open ? <ChevronDownIcon className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-content-muted" />
              : <ChevronRightIcon className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-content-muted" />}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-1.5 py-0.5 rounded font-medium ${event.denied ? 'bg-red-500/20 text-red-300' : 'bg-orange-500/20 text-orange-300'}`}>
              {event.denied ? t('events.blocked') : t('events.detected')}
            </span>
            {(event.timestampIso || event.timestamp) && (
              <span className="text-content-muted font-mono" title={event.timestampIso ? `${event.timestampIso} (UTC)` : undefined}>
                {event.timestampIso ? formatDateTime(event.timestampIso) : event.timestamp}
              </span>
            )}
            {event.clientIp && <span className="text-cyan-400 font-mono">{event.clientIp}</span>}
            {event.anomalyScore !== undefined && (
              <span className="px-1.5 py-0.5 bg-red-500/10 text-red-300 rounded font-mono">
                {t('events.score')} {event.anomalyScore}{event.anomalyThreshold !== undefined ? ` ≥ ${event.anomalyThreshold}` : ''}
              </span>
            )}
            {realRules.length > 0 && (
              <span className="text-content-muted">{realRules.length} {t('events.rulesCount', { count: realRules.length })}</span>
            )}
          </div>
          {(event.method || event.uri) && (
            <p className="text-content-secondary font-mono break-all">{event.method} {event.uri}</p>
          )}
          {!event.uri && realRules.length === 0 && (
            <p className="text-content-secondary font-mono break-all">{event.raw}</p>
          )}
        </div>
      </button>

      {open && realRules.length > 0 && (
        <div className="px-3 pb-3 pl-8 space-y-2 border-t border-border/40 pt-2">
          {realRules.map((r, i) => (
            <div key={i} className="space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-2">
                {r.ruleId && <span className="font-mono text-red-300">#{r.ruleId}</span>}
                {r.severity && <span className={`font-medium ${SEVERITY_CLS[r.severity] ?? 'text-content-muted'}`}>{r.severity}</span>}
                <span className="text-content-primary break-words">{r.msg}</span>
              </div>
              {r.data && <p className="text-content-muted font-mono break-all pl-2">{r.data}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
