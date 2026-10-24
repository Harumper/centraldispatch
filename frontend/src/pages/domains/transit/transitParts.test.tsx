// SPDX-License-Identifier: AGPL-3.0-or-later
/** The transit graph's parts, isolated (jsdom draws no full React Flow): the calm hop card, the padlock pill, the edge stroke by state. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider, type NodeProps } from 'reactflow';
import TransitHopNode, { type HopData } from './TransitHopNode';
import TransitSegmentPill from './TransitSegmentPill';
import { STATE_LOOK, STATE_STROKE } from './transitStyles';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const hop = (node: Record<string, unknown>, showAgent = false) => render(<ReactFlowProvider><TransitHopNode {...({ id: 'n', data: { node, showAgent } } as unknown as NodeProps<HopData>)} /></ReactFlowProvider>);

describe('transit parts', () => {
  it('hop: « TLS ended here » with owner / mode / custody STACKED; « crossed » otherwise; the agent only when the edition carries it', () => {
    hop({ kind: 'master', id: 'm', name: 'master', terminates: true, cert: { owner: 'CD', mode: 'DNS_WILDCARD', custody: 'CENTRAL' } });
    const t = screen.getByTestId('transit-terminates');
    expect([...t.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['transit.owner.CD', 'transit.mode.DNS_WILDCARD', 'transit.custody.CENTRAL']);
    const b = hop({ kind: 'backend', id: 'b', name: '10.0.0.5:443', terminates: false, endpoint: { location: 'vpn', agent: true } });
    expect(b.getByText('transit.crossed')).toBeInTheDocument();
    expect(b.getByText('transit.location.vpn')).toBeInTheDocument();
    expect(b.queryByTestId('transit-agent')).toBeNull();
    const c = hop({ kind: 'backend', id: 'b', name: 'x', terminates: false, endpoint: { location: 'lan', agent: true } }, true);
    expect(c.getByTestId('transit-agent')).toBeInTheDocument();
  });

  it('pill: ONE short word + the glyph (no long label on the edge), solid surface + the state\'s border; the full wording, notes and services in the tooltip', () => {
    render(<TransitSegmentPill edge={{ state: 'clear', notes: ['viaTunnel'], gap: true, services: ['svc-a', 'svc-b'] }} />);
    const p = screen.getByTestId('transit-seg-clear');
    expect(p).toHaveTextContent('🔓transit.short.clear');
    expect(p).not.toHaveTextContent('transit.states.clear');
    expect(p.className).toContain('bg-surface-secondary');
    expect(p.className).toContain('border-danger');
    expect(p.dataset.gap).toBe('true');
    expect(p.className).toContain('ring-warning');
    expect(p.getAttribute('title')).toBe('transit.states.clear · transit.notes.viaTunnel · svc-a, svc-b');
    expect(p).toHaveAccessibleName('transit.states.clear');
    expect(screen.getByLabelText('transit.notes.viaTunnel')).toBeInTheDocument();
    for (const s of ['verified', 'unverified', 'clear', 'passthrough', 'unverifiable'] as const) expect(STATE_LOOK[s].cls).not.toMatch(/(green|amber|red|cyan|orange)-\d{3}/);
  });

  it('edge stroke: the state IS the colour (tokens); clear is dashed too (not colour alone)', () => {
    expect(STATE_STROKE.verified.stroke).toBe('var(--color-success)');
    expect(STATE_STROKE.unverified.stroke).toBe('var(--color-warning)');
    expect(STATE_STROKE.clear).toEqual({ stroke: 'var(--color-danger)', dash: '6 4' });
    expect(STATE_STROKE.passthrough.stroke).toBe('var(--color-accent)'); // cyan as before: info turned blue, the tunnel's colour
  });
});
