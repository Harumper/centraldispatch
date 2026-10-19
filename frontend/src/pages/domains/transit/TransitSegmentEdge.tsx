// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A segment of the transit graph — the FOCAL element: the edge's stroke is the state's colour (token; clear dashed
 * too), smoothstep right → left (transitLayout.edgeGeometry: trunk then leg, no crossing in the fan-out), ONE compact
 * padlock pill centred on it (EdgeLabelRenderer, the canvas SwitchEdge pattern). Parallel edges sit in lanes. Read only.
 */
import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from 'reactflow';
import type { GraphEdge } from '../../../lib/transitGraph';
import { edgeGeometry } from './transitLayout';
import { STATE_STROKE } from './transitStyles';
import TransitSegmentPill from './TransitSegmentPill';

export default function TransitSegmentEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<GraphEdge>) {
  if (!data) return null;
  const { path, label } = edgeGeometry({ sourceX, sourceY, targetX, targetY, lane: data.lane, lanes: data.lanes });
  const look = STATE_STROKE[data.state];
  return (
    <>
      <BaseEdge id={id} path={path} style={{ stroke: look.stroke, strokeWidth: 2, strokeDasharray: look.dash }} />
      <EdgeLabelRenderer>
        <div className="nodrag nopan absolute pointer-events-auto" style={{ transform: `translate(-50%, -50%) translate(${label.x}px, ${label.y}px)` }}>
          <TransitSegmentPill edge={data} />
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
