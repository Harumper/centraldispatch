// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4c — the HA overlay follows the selection: a Master selected → drawn; deselected → cleared; no Master selected → nothing fetched. */
import '../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Node } from 'reactflow';
import HaCanvasOverlay from './HaCanvasOverlay';

const api = vi.hoisted(() => ({ status: vi.fn(async () => ({ active: true, masterTlsSource: 'CD_FILES', masterReplicas: 2, edgeSubnet: 's', rolling: null,
  masters: [{ id: 'm1', name: 'master', containerName: 'traefik-master', edge: { name: 'e', state: 'running', drift: null }, replicas: [{ name: 'traefik-master', server: 'r1', state: 'running', edge: ['UP'] }, { name: 'traefik-master-r2', server: 'r2', state: 'running', edge: ['UP'] }], standby: [] }] })) }));
vi.mock('./haApi', async (orig) => ({ ...(await orig<object>()), haApi: api }));

const nodes = (selected: boolean): Node[] => [{ id: 'traefik-m1', type: 'traefikNode', position: { x: 0, y: 0 }, selected, data: { id: 'm1', parentId: null } }];

describe('HaCanvasOverlay (lot UI-4c)', () => {
  it('drawn on selection, cleared on deselection; nothing fetched without a selected Master', async () => {
    const onOverlay = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(<QueryClientProvider client={client}><HaCanvasOverlay nodes={nodes(false)} onOverlay={onOverlay} /></QueryClientProvider>);
    expect(api.status).not.toHaveBeenCalled();
    rerender(<QueryClientProvider client={client}><HaCanvasOverlay nodes={nodes(true)} onOverlay={onOverlay} /></QueryClientProvider>);
    await waitFor(() => expect(onOverlay).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: expect.arrayContaining([expect.objectContaining({ id: 'ha-edge-m1' })]) })));
    rerender(<QueryClientProvider client={client}><HaCanvasOverlay nodes={nodes(false)} onOverlay={onOverlay} /></QueryClientProvider>);
    await waitFor(() => expect(onOverlay).toHaveBeenLastCalledWith(null));
  });
});
