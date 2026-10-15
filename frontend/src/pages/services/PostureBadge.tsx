// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 1 — the TLS posture badge of a service row: the Transit view's own vocabulary (glyph, colours,
 * labels of TransitLegend), the WEAKEST path as head, every path in the tooltip, and a click to the Transit
 * view of that path's domain. Deduced from the configuration, never probed — the tooltip says so.
 */
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ServicePosture } from '../../lib/servicePosture';
import { postureLook, usePostureLabel } from './postureLook';

export default function PostureBadge({ posture }: { posture: ServicePosture }) {
  const { t } = useTranslation(['services', 'domains']);
  const navigate = useNavigate();
  const label = usePostureLabel();
  const { glyph, cls } = postureLook(posture.head);
  const lines = posture.entries.map((e) => t('services:posture.detail', {
    domain: e.domainName, target: e.target, state: e.state ? label(e.state) : t('services:posture.noModel'),
  }));
  const title = [...lines, t('services:posture.deduced')].join('\n');
  const weakest = posture.weakest;
  const open = (ev: React.MouseEvent) => { ev.stopPropagation(); if (weakest) navigate(`/domains/${weakest.domainId}?tab=certificate#transit-tls`); };
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={open} disabled={!weakest} title={title} data-testid="posture-badge" data-posture={posture.head}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${cls} ${weakest ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}>
        <span aria-hidden="true">{glyph}</span>{label(posture.head)}
        {posture.entries.length > 1 && <span className="opacity-70">· {posture.entries.length}</span>}
      </button>
      {posture.wafBypassed && <span className="rounded px-2 py-0.5 text-xs badge-warning" data-testid="posture-waf-bypassed">{t('services:posture.wafBypassed')}</span>}
    </span>
  );
}
