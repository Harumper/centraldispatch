// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A segment of the transit graph — the FOCAL element: the edge's stroke is the state's colour (token), the padlock pill
 * rides in its middle (EdgeLabelRenderer, the canvas SwitchEdge pattern). Parallel edges (same hop, two states) are
 * offset in lanes so both padlocks show. Read only.
 */
import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from 'reactflow';
import { laneOffset, type GraphEdge } from '../../../lib/transitGraph';
import { STATE_STROKE } from './transitStyles';
import TransitSegmentPill from './TransitSegmentPill';

export default function TransitSegmentEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<GraphEdge>) {
  if (!data) return null;
  const off = laneOffset(data.lane, data.lanes);
  const path = `M ${sourceX},${sourceY + off} L ${targetX},${targetY + off}`;
  const look = STATE_STROKE[data.state];
  return (
    <>
      <BaseEdge id={id} path={path} style={{ stroke: look.stroke, strokeWidth: 2.5, strokeDasharray: look.dash }} />
      <EdgeLabelRenderer>
        <div className="nodrag nopan absolute pointer-events-auto" style={{ transform: `translate(-50%, -50%) translate(${(sourceX + targetX) / 2}px, ${(sourceY + targetY) / 2 + off}px)` }}>
          <TransitSegmentPill edge={data} />
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
