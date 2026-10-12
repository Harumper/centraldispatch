// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-4c — the canvas' extension point for the Pro overlays: a feature off → its module is never
 * loaded and draws nothing; on → what its controller hands back is merged (nodes and edges), and
 * cleared when it hands back null.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { OverlayControllerProps } from './eeOverlays';

const features = vi.hoisted(() => ({ ready: true, vpn: false, delegation: false, agent: false, masterHa: false }));
const loaded = vi.hoisted(() => [] as string[]);
const handles = vi.hoisted(() => ({} as Record<string, (o: unknown) => void>));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => features }));
vi.mock('../../eeModules', () => ({
  eeLazy: (module: string) => function Controller({ onOverlay }: OverlayControllerProps) { loaded.push(module); handles[module] = onOverlay as (o: unknown) => void; return null; },
}));
const { useEeOverlays } = await import('./eeOverlays');

function Harness({ children }: { children: ReactNode }) { return <>{children}</>; }

describe('useEeOverlays (lot UI-4c)', () => {
  beforeEach(() => { loaded.length = 0; Object.assign(features, { agent: false, masterHa: false }); });

  it('features off: no module loaded, nothing drawn', () => {
    const { result } = renderHook(() => useEeOverlays([]));
    render(<Harness>{result.current.controllers}</Harness>);
    expect(loaded).toEqual([]);
    expect(result.current.overlay).toEqual({ nodes: [], edges: [] });
  });

  it('features on: each controller\'s overlay merged; null clears it', async () => {
    Object.assign(features, { agent: true, masterHa: true });
    const { result } = renderHook(() => useEeOverlays([]));
    render(<Harness>{result.current.controllers}</Harness>);
    await waitFor(() => expect(new Set(loaded)).toEqual(new Set(['masterHa', 'agent'])));
    act(() => { handles.masterHa({ nodes: [{ id: 'ha-edge-m1' }], edges: [{ id: 'e1' }] }); handles.agent({ nodes: [{ id: 'agent-overlay-k1' }], edges: [] }); });
    expect(result.current.overlay.nodes.map((n) => n.id)).toEqual(['ha-edge-m1', 'agent-overlay-k1']);
    act(() => handles.masterHa(null));
    expect(result.current.overlay.nodes.map((n) => n.id)).toEqual(['agent-overlay-k1']);
  });
});
