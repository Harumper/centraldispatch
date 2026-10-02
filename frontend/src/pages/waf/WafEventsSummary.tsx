// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { countByRule, countBySeverity } from './wafLogParser';
import type { WafEvent } from './wafLogParser';

const SEVERITY_STYLE: Record<string, string> = {
  CRITICAL: 'bg-red-500/20 text-red-300',
  ERROR: 'bg-orange-500/20 text-orange-300',
  WARNING: 'bg-amber-500/20 text-amber-300',
  NOTICE: 'bg-blue-500/20 text-blue-300',
};

const TOP_RULES = 8;

/**
 * Aggregated counters over the fetched events (C7 v2) — severity totals and
 * the most-triggered rules, THE view that guides exclusion calibration
 * (which rules generate the noise). Scoring rules are excluded upstream.
 */
export default function WafEventsSummary({ events }: { events: WafEvent[] }) {
  const { t } = useTranslation('waf');
  if (events.length === 0) return null;

  const severities = countBySeverity(events);
  const rules = countByRule(events);
  const blocked = events.filter(e => e.denied).length;

  return (
    <div className="space-y-3 mb-4">
      {/* Severity + verdict chips */}
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="px-2 py-1 rounded bg-surface-tertiary text-content-secondary">
          {events.length} {t('events.summaryEvents', { count: events.length })}
        </span>
        {blocked > 0 && (
          <span className="px-2 py-1 rounded bg-red-500/20 text-red-300 font-medium">{blocked} {t('events.blocked')}</span>
        )}
        {Object.entries(SEVERITY_STYLE).map(([sev, cls]) =>
          severities[sev] ? <span key={sev} className={`px-2 py-1 rounded font-medium ${cls}`}>{severities[sev]} {sev}</span> : null
        )}
      </div>

      {/* Most-triggered rules — calibration guide */}
      {rules.length > 0 && (
        <div className="bg-surface-tertiary rounded-lg p-3">
          <div className="text-xs text-content-muted mb-2">{t('events.topRules')}</div>
          <div className="space-y-1">
            {rules.slice(0, TOP_RULES).map(r => (
              <div key={r.ruleId} className="flex items-baseline gap-2 text-xs">
                <span className="font-mono text-red-300 flex-shrink-0">#{r.ruleId}</span>
                <span className="font-mono text-content-primary flex-shrink-0">×{r.count}</span>
                <span className="text-content-secondary truncate">{r.msg}</span>
              </div>
            ))}
            {rules.length > TOP_RULES && (
              <p className="text-xs text-content-muted">+{rules.length - TOP_RULES} {t('events.moreRules')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
