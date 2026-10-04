// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A2 — static topology diagrams in the canvas colours, without React Flow nor API calls
 * (both modules are mocked to THROW: importing or calling them fails the test).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('reactflow', () => { throw new Error('React Flow must not be pulled into the setup diagrams'); });
vi.mock('../../services/api', () => { throw new Error('the setup diagrams must not call the API'); });
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: { name?: string }) => (p?.name ? `${k}:${p.name}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const { default: TopologyDiagram } = await import('./TopologyDiagram');

describe('TopologyDiagram', () => {
  it('"Master only": Internet (shared planet) → purple Master → domains, no dispatcher', () => {
    render(<TopologyDiagram variant="master" />);
    expect(screen.getByTestId('diagram-internet').className).toMatch(/border-emerald-500/);
    expect(screen.getByTestId('diagram-planet').innerHTML).not.toContain('animate-spin'); // the shared globe is static (lot A)
    expect(screen.getByTestId('diagram-master').className).toMatch(/border-purple-500 bg-purple-500\/10/);
    expect(screen.getAllByTestId('diagram-domain')).toHaveLength(2);
    expect(screen.queryByTestId('diagram-dispatcher')).not.toBeInTheDocument();
    expect(screen.getByText('setup:diagram.masterCaption')).toBeInTheDocument();
  });
  it('"Master + dispatchers": blue dispatchers, each with an amber WAF, plus a domain served by the Master itself', () => {
    render(<TopologyDiagram variant="dispatchers" />);
    const dispatchers = screen.getAllByTestId('diagram-dispatcher');
    expect(dispatchers).toHaveLength(2);
    for (const d of dispatchers) expect(d.className).toMatch(/border-blue-500 bg-blue-500\/10/);
    expect(screen.getAllByTestId('diagram-waf')).toHaveLength(2);
    expect(screen.getAllByTestId('diagram-domain')).toHaveLength(3);
    expect(screen.getByText('setup:diagram.dispatchersCaption')).toBeInTheDocument();
  });
  it('two planets on one page get distinct clip ids (no SVG id collision)', () => {
    render(<><TopologyDiagram variant="master" /><TopologyDiagram variant="dispatchers" /></>);
    const ids = Array.from(document.querySelectorAll('clipPath')).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
