// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Master → Dispatcher edge.
 *
 * The built-in `smoothstep` edge puts its horizontal segment at the vertical
 * midpoint between source and target. Between the master row and the
 * dispatcher row that midpoint lands inside the WAF row, so an edge heading to
 * a neighbouring dispatcher was drawn straight across the WAF card.
 *
 * This edge pins the horizontal segment at the bus height the layout computed from
 * the REAL row heights (layoutMetrics.busCenterY, carried in edge.data.busCenterY),
 * mid-way through the free corridor between the master row and the WAF row. Only
 * master → dispatcher/WAF edges use it; every other layer keeps the default smoothstep.
 */
import { memo } from 'react';
import { BaseEdge, type EdgeProps } from 'reactflow';
import { masterBusPath } from './masterBusPath';

function MasterBusEdge({
  sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd, data,
}: EdgeProps<{ busCenterY?: number }>) {
  const { path } = masterBusPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, centerY: data?.busCenterY });
  return <BaseEdge path={path} style={style} markerEnd={markerEnd} />;
}

export default memo(MasterBusEdge);
