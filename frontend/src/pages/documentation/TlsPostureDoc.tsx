// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 — documentation of the backend TLS posture: the badge (the Transit view's own vocabulary), probed vs
 * deduced, the backend probe, real strict bridging (server name + trust anchor) and the cert agent (Pro).
 */
import { useTranslation } from 'react-i18next';
import { Alert } from './DocHelpers';
import { SEGMENT_STATES, STATE_LOOK } from '../domains/transit/transitStyles';

const POINTS = ['probe', 'cadence', 'strict', 'anchor', 'check', 'agent', 'recommender'] as const;

export default function TlsPostureDoc() {
  const { t } = useTranslation(['docs', 'domains']);
  return (
    <div className="space-y-4" data-testid="doc-tls-posture">
      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-2">{t('docs:tlsPosture.title')}</h3>
        <p className="text-content-secondary text-sm">{t('docs:tlsPosture.intro')}</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {SEGMENT_STATES.map((s) => (
          <li key={s} className="flex items-start gap-2 text-sm">
            <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 ${STATE_LOOK[s].cls}`}>{STATE_LOOK[s].glyph}</span>
            <span className="text-content-secondary">{t(`domains:transit.legend.${s}`)}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-content-secondary">{t('docs:tlsPosture.weakest')}</p>
      <div className="space-y-2 text-sm text-content-secondary">
        {POINTS.map((p) => (
          <div key={p} className="flex items-start gap-2">
            <span className="text-link mt-0.5">&#x2022;</span>
            <span><strong className="text-content-primary">{t(`docs:tlsPosture.${p}Strong`)}</strong> — {t(`docs:tlsPosture.${p}`)}</span>
          </div>
        ))}
      </div>
      <Alert type="info">{t('docs:tlsPosture.honesty')}</Alert>
    </div>
  );
}
