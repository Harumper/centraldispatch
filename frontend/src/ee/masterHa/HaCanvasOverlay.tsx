// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — the HA overlay of the canvas: a Master selected while HA is on → its edge (in front of it,
 * with its drift) and its other replicas drawn beside it, linked to it (no standby host since lot 4). Ephemeral and
 * clean, like the issuance path (UI-3b): outside the store and the layout, gone with the selection; the
 * state is the HA status route's — no probe added. Renders nothing itself (a controller).
 */
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { OverlayControllerProps } from '../../pages/canvas/eeOverlays';
import { haApi } from './haApi';
import { haOverlay } from './haOverlay';

export default function HaCanvasOverlay({ nodes, onOverlay }: OverlayControllerProps) {
  const { t } = useTranslation('masterHa');
  const master = nodes.find((n) => n.selected && n.type === 'traefikNode' && !(n.data as { parentId?: string | null }).parentId);
  const { data: status } = useQuery({ queryKey: ['master-ha'], queryFn: haApi.status, enabled: !!master, refetchInterval: master ? 15_000 : false });
  const overlay = useMemo(() => (master ? haOverlay(master, status, t) : null), [master, status, t]);
  const key = overlay ? JSON.stringify([overlay.nodes.map((n) => [n.id, n.position, n.data]), overlay.edges.map((e) => [e.id, e.label])]) : '';
  useEffect(() => { onOverlay(overlay); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onOverlay(null), [onOverlay]);
  return null;
}
