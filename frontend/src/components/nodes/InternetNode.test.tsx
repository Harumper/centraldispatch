/** Canvas Lot 2: the Internet node probes /health through the shared Axios client (no raw fetch). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ReactFlowProvider, type NodeProps } from 'reactflow';
import InternetNode from './InternetNode';

const api = vi.hoisted(() => ({ getHealth: vi.fn(async () => ({ data: { status: 'ok' } })) }));
vi.mock('../../services/api', () => ({ systemApi: { getHealth: api.getHealth } }));

const props = { id: 'internet-main', type: 'internetNode', selected: false, isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false, data: {} } as unknown as NodeProps;

describe('InternetNode', () => {
  it('healthy probe → Connected with a latency, via systemApi.getHealth; no window.fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<ReactFlowProvider><InternetNode {...props} /></ReactFlowProvider>);
    await waitFor(() => expect(api.getHealth).toHaveBeenCalled());
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/\dms$/)).toBeInTheDocument());
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  it('probe failure → Offline', async () => {
    api.getHealth.mockRejectedValueOnce(new Error('down'));
    render(<ReactFlowProvider><InternetNode {...props} /></ReactFlowProvider>);
    expect(await screen.findByText('Offline')).toBeInTheDocument();
  });
});
