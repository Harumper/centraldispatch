// SPDX-License-Identifier: AGPL-3.0-or-later
/** The padlock pill a transit edge carries in its middle: glyph + short state label, the axis B gap ring, the notes as a tooltip, 🛡 through the VPN. */
import { useTranslation } from 'react-i18next';
import type { GraphEdge } from '../../../lib/transitGraph';
import { GAP_CLS, STATE_LOOK } from './transitStyles';

export default function TransitSegmentPill({ edge }: { edge: Pick<GraphEdge, 'state' | 'notes' | 'gap' | 'services'> }) {
  const { t } = useTranslation('domains');
  const look = STATE_LOOK[edge.state];
  const notes = edge.notes.map((n) => t(`transit.notes.${n}`));
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs shadow-sm ${look.cls} ${edge.gap ? GAP_CLS : ''}`}
      data-testid={`transit-seg-${edge.state}`} data-gap={edge.gap || undefined} title={[...notes, edge.services.join(', ')].filter(Boolean).join(' · ') || undefined}>
      <span aria-hidden="true">{look.glyph}</span>{t(`transit.states.${edge.state}`)}
      {edge.notes.includes('viaTunnel') && <span aria-label={t('transit.notes.viaTunnel')}>🛡</span>}
    </span>
  );
}
