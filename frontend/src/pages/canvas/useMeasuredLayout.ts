// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas layout Lot 2 — the measure dance, React side. Nodes seeded hidden by the store are
 * measured by React Flow 11 (node.height lands in the store through onNodesChange); once
 * useNodesInitialized() is true and every pending node has a height, relayout + reveal in one
 * store update. fitView runs once per request (first reveal, view/domain change) instead of
 * the old 200 ms timer. One frame after a reveal the nodes are "settled": they get the class
 * that lets later row moves (Lot 3 dynamic relayout) slide instead of jump.
 */
import { useEffect, useRef } from 'react';
import { useNodesInitialized, useReactFlow } from 'reactflow';
import { useCanvasStore } from '../../stores/canvasStore';
import { allMeasured, allSettled } from '../../stores/measuredLayout';

export const FIT_VIEW_OPTIONS = { padding: 0.2, duration: 300 } as const;

export function useMeasuredLayout(fitKey: string) {
  const initialized = useNodesInitialized();
  const { fitView } = useReactFlow();
  const nodes = useCanvasStore((s) => s.nodes);
  const pending = useCanvasStore((s) => s.pendingMeasure);
  const relayout = useCanvasStore((s) => s.relayout);
  const settleNodes = useCanvasStore((s) => s.settle);
  const wantFit = useRef(true);
  const lastFitKey = useRef(fitKey);

  if (lastFitKey.current !== fitKey) { lastFitKey.current = fitKey; wantFit.current = true; }

  useEffect(() => {
    if (nodes.length === 0) return;
    if (pending.size > 0) {
      if (!initialized || !allMeasured(nodes, pending)) return;
      relayout();
      return; // the reveal changes `nodes`; the fit runs on the next pass, on final positions
    }
    if (wantFit.current) {
      wantFit.current = false;
      fitView(FIT_VIEW_OPTIONS);
    }
    if (!allSettled(nodes)) {
      const frame = requestAnimationFrame(settleNodes); // next frame: the reveal itself must not animate
      return () => cancelAnimationFrame(frame);
    }
  }, [initialized, nodes, pending, relayout, settleNodes, fitView, fitKey]);
}
