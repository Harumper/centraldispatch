// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-4c — the canvas' extension point for the Pro modules' ephemeral overlays (open-core boundary:
 * reached through eeModules, never imported by name). Each module renders an invisible controller that
 * reads the selection and hands back {nodes, edges} to draw over the topology — outside the store and
 * the layout, gone with the selection. Absent module or feature off → nothing is loaded.
 */
import { Suspense, useCallback, useMemo, useState } from 'react';
import type { Edge, Node } from 'reactflow';
import { eeLazy } from '../../eeModules';
import { useFeatures } from '../../hooks/useFeatures';

export interface CanvasOverlay { nodes: Node[]; edges: Edge[] }
export interface OverlayControllerProps { nodes: Node[]; onOverlay: (o: CanvasOverlay | null) => void }

const HaCanvasOverlay = eeLazy<OverlayControllerProps>('masterHa', 'HaCanvasOverlay');
const AgentCanvasOverlay = eeLazy<OverlayControllerProps>('agent', 'AgentCanvasOverlay');

/** The overlays of the modules this server offers, merged. */
export function useEeOverlays(nodes: Node[]) {
  const features = useFeatures();
  const [ha, setHa] = useState<CanvasOverlay | null>(null);
  const [agent, setAgent] = useState<CanvasOverlay | null>(null);
  const onHa = useCallback((o: CanvasOverlay | null) => setHa(o), []);
  const onAgent = useCallback((o: CanvasOverlay | null) => setAgent(o), []);
  const controllers = (
    <Suspense fallback={null}>
      {features.masterHa && <HaCanvasOverlay nodes={nodes} onOverlay={onHa} />}
      {features.agent && <AgentCanvasOverlay nodes={nodes} onOverlay={onAgent} />}
    </Suspense>
  );
  const merged = useMemo<CanvasOverlay>(() => ({
    nodes: [...(features.masterHa ? ha?.nodes ?? [] : []), ...(features.agent ? agent?.nodes ?? [] : [])],
    edges: [...(features.masterHa ? ha?.edges ?? [] : []), ...(features.agent ? agent?.edges ?? [] : [])],
  }), [ha, agent, features.masterHa, features.agent]);
  return { controllers, overlay: merged };
}
