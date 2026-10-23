// SPDX-License-Identifier: AGPL-3.0-or-later
/** Vue transit TLS, lot T2 — the six segment states, and the honest limit of « verified ». */
import { useTranslation } from 'react-i18next';
import { GAP_CLS, SEGMENT_STATES, STATE_LOOK } from './transitStyles';

export default function TransitLegend() {
  const { t } = useTranslation('domains');
  return (
    <div className="rounded-lg bg-surface-tertiary/50 p-3 space-y-2" data-testid="transit-legend">
      <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
        {SEGMENT_STATES.map((s) => (
          <li key={s} className="flex items-start gap-2">
            <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 ${STATE_LOOK[s].cls}`}>{STATE_LOOK[s].glyph}</span>
            <span className="text-content-secondary">{t(`transit.legend.${s}`)}</span>
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-2 text-xs text-content-secondary">
        <span className={`inline-block h-3 w-6 rounded-full border border-warning-border ${GAP_CLS}`} aria-hidden="true" />{t('transit.legend.gap')}
      </p>
      <p className="text-xs text-content-muted">{t('transit.limit')}</p>
    </div>
  );
}
