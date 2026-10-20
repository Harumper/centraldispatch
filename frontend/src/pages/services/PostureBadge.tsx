// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 1 — the TLS posture badge of a service row: the Transit view's own vocabulary (glyph, colours,
 * labels of TransitLegend), the WEAKEST path as head, every path in the tooltip, and a click to the Transit
 * view of that path's domain. Each path says whether it is MEASURED (CD probed the backend — with the date) or
 * deduced from the configuration (brique 2); a failed latest probe is mentioned, it never moves the badge.
 */
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ServicePosture } from '../../lib/servicePosture';
import { isMeasured, postureLook, usePostureLabel } from './postureLook';
import { tlsTransitPath } from '../../lib/tlsLinks';

export default function PostureBadge({ posture }: { posture: ServicePosture }) {
  const { t } = useTranslation(['services', 'domains']);
  const navigate = useNavigate();
  const label = usePostureLabel();
  const { glyph, cls } = postureLook(posture.head, posture.weakest);
  const day = (iso: string) => new Date(iso).toLocaleDateString();
  const origin = (e: ServicePosture['entries'][number]) => {
    if (!e.state) return '';
    const how = isMeasured(e) ? t('services:posture.probedOn', { date: day(e.measuredAt!) })
      : e.staleProbeAt ? t('services:posture.probeStale', { date: day(e.staleProbeAt) }) : t('services:posture.deducedShort');
    return ` (${how})${e.lastAttemptError ? ` — ${t('services:posture.lastAttemptFailed', { error: e.lastAttemptError })}` : ''}`;
  };
  const stateOf = (e: ServicePosture['entries'][number]) => (e.state ? label(e.state, e) + (e.state === 'verified' && e.via ? ` (${t(`services:posture.via.${e.via}`)})` : '') : t('services:posture.noModel'));
  const lines = posture.entries.map((e) => t('services:posture.detail', { domain: e.domainName, target: e.target, state: stateOf(e) }) + origin(e));
  const title = [...lines, t('services:posture.deduced')].join('\n');
  const measured = isMeasured(posture.weakest); // lot B: never « probed » on a hop the probe cannot judge (plain HTTP)
  const weakest = posture.weakest;
  const open = (ev: React.MouseEvent) => { ev.stopPropagation(); if (weakest) navigate(tlsTransitPath(weakest.domainId)); };
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={open} disabled={!weakest} title={title} data-testid="posture-badge" data-posture={posture.head} data-measured={measured || undefined}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${cls} ${weakest ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}>
        <span aria-hidden="true">{glyph}</span>{label(posture.head, posture.weakest)}
        {posture.head === 'verified' && weakest?.via && <span className="opacity-70">· {t(`services:posture.via.${weakest.via}`)}</span>}
        {measured && <span className="opacity-70">· {t('services:posture.measuredTag')}</span>}
        {posture.entries.length > 1 && <span className="opacity-70">· {posture.entries.length}</span>}
      </button>
      {posture.wafBypassed && <span className="rounded px-2 py-0.5 text-xs badge-warning" data-testid="posture-waf-bypassed">{t('services:posture.wafBypassed')}</span>}
    </span>
  );
}
