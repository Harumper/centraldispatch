// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The ONE treatment of a transit edge: a compact pill centred on it — padlock glyph + ONE short word, solid surface +
 * the state's border (tokens), the axis B gap ring, 🛡 through the VPN. The full wording (« encrypted, verified (public
 * roots) »), the notes and the services go in the tooltip; the legend explains the states.
 */
import { useTranslation } from 'react-i18next';
import type { GraphEdge } from '../../../lib/transitGraph';
import { GAP_CLS, PILL_LOOK, STATE_LOOK } from './transitStyles';

export default function TransitSegmentPill({ edge }: { edge: Pick<GraphEdge, 'state' | 'notes' | 'gap' | 'services'> }) {
  const { t } = useTranslation('domains');
  const notes = edge.notes.map((n) => t(`transit.notes.${n}`));
  const full = t(`transit.states.${edge.state}`);
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border bg-surface-secondary px-2 py-0.5 text-xs font-medium shadow-sm ${PILL_LOOK[edge.state]} ${edge.gap ? GAP_CLS : ''}`}
      data-testid={`transit-seg-${edge.state}`} data-gap={edge.gap || undefined} title={[full, ...notes, edge.services.join(', ')].filter(Boolean).join(' · ')} aria-label={full}>
      <span aria-hidden="true">{STATE_LOOK[edge.state].glyph}</span>{t(`transit.short.${edge.state}`)}
      {edge.notes.includes('viaTunnel') && <span aria-label={t('transit.notes.viaTunnel')}>🛡</span>}
    </span>
  );
}
