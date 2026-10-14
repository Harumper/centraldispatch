// SPDX-License-Identifier: AGPL-3.0-or-later
/** Interactive canvas Lot 1: the legend is a toolbar-opened top-right popover (not a bottom-left panel over the nodes) and explains node states, edge states and the animation. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider } from 'reactflow';
import CanvasLegend from './CanvasLegend';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe('CanvasLegend', () => {
  it('closed → nothing; open → a top-right panel (below the toolbar) with edge states, animation note, node states; close button works', async () => {
    const onClose = vi.fn();
    const { container, rerender } = render(<ReactFlowProvider><CanvasLegend open={false} onClose={onClose} /></ReactFlowProvider>);
    expect(screen.queryByTestId('canvas-legend')).toBeNull();
    rerender(<ReactFlowProvider><CanvasLegend open onClose={onClose} /></ReactFlowProvider>);
    const legend = screen.getByTestId('canvas-legend');
    const panel = container.querySelector('.react-flow__panel')!;
    expect(panel.className).toContain('top');
    expect(panel.className).toContain('right');
    expect(panel.className).toContain('mt-14'); // below the top-right toolbar row, never over the bottom-left zoom controls
    expect(legend).toHaveTextContent('canvas:edgeStates.healthy');
    expect(legend).toHaveTextContent('canvas:edgeStates.down');
    expect(legend).toHaveTextContent('canvas:edgeStates.unknown');
    expect(legend).toHaveTextContent('canvas:legendAnimation');
    for (const k of ['wafDegraded', 'noRoute', 'certIssue', 'backendUnreachable', 'recreateRequired', 'localCheckFail']) expect(legend).toHaveTextContent(`canvas:nodeStates.${k}`);
    expect(legend).not.toHaveTextContent('nodeColors'); // per-family colours are gone
    await userEvent.click(screen.getByRole('button', { name: 'canvas:legendClose' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('UI-3a: the cert layer\'s marks are explained only while the layer is on', () => {
    const { rerender } = render(<ReactFlowProvider><CanvasLegend open onClose={() => {}} /></ReactFlowProvider>);
    expect(screen.queryByTestId('legend-cert-layer')).toBeNull();
    rerender(<ReactFlowProvider><CanvasLegend open onClose={() => {}} certLayer /></ReactFlowProvider>);
    expect(screen.getByTestId('legend-cert-layer')).toHaveTextContent('canvas:certLayer.legend.central');
    expect(screen.getByTestId('legend-cert-layer')).toHaveTextContent('canvas:certLayer.legend.isolated');
    for (const k of ['acmeWire', 'provides']) expect(screen.getByTestId('legend-cert-layer')).toHaveTextContent(`canvas:certLayer.legend.${k}`); // cd-certs' links
  });
});
