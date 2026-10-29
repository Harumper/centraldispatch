// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — « an agent covers this domain », read-only: the mark next to the termination and the Termination tab's list
 * appear when ≥ 1 deployment covers the domain (agent, health, backend, names, installed or not, a link to the agent),
 * and NOTHING when none covers it — no action, no attach button. ONE request feeds every domain.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DomainCoverage } from './agentApi';

const st = vi.hoisted(() => ({ coverage: {} as Record<string, unknown[]>, calls: 0 }));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: { coverage: async () => { st.calls += 1; return st.coverage; } } }));
vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (k: string, o?: { name?: string }) => (o?.name ? `${k}:${o.name}` : k) }) }));
const { default: AgentCoverageMark } = await import('./AgentCoverageMark');
const { default: DomainAgentCoverage } = await import('./DomainAgentCoverage');

const cov = (over: Partial<DomainCoverage> = {}): DomainCoverage => ({
  deploymentId: 'dep1', names: ['www.d.com'], lastInstalledAt: '2026-10-01T00:00:00Z', lastError: null,
  agent: { id: 'a1', name: 'agent-web', health: 'healthy' }, backend: { id: 'b1', name: 'web-1' }, ...over,
});
const renderIt = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

beforeEach(() => { st.coverage = {}; st.calls = 0; });

describe('lot T1 — agent coverage of a domain', () => {
  it('covered: the mark and the list (agent link, health, backend, names, installed or not) — no button', async () => {
    st.coverage = { d1: [cov(), cov({ deploymentId: 'dep2', names: ['api.d.com'], lastInstalledAt: null, agent: { id: 'a2', name: 'agent-api', health: 'offline' }, backend: null })] };
    renderIt(<><AgentCoverageMark domainId="d1" /><DomainAgentCoverage domainId="d1" /></>);
    expect(await screen.findByTestId('tls-termination-agent')).toHaveAttribute('data-count', '2');
    const rows = await screen.findAllByTestId('tls-agent-coverage-row');
    expect(within(rows[0]).getByRole('link', { name: 'agent-web' })).toHaveAttribute('href', '/agents/a1');
    expect(rows[0]).toHaveTextContent('health.healthy');
    expect(rows[0]).toHaveTextContent('coverage.backend:web-1');
    expect(rows[0]).toHaveTextContent('www.d.com');
    expect(rows[0]).toHaveTextContent('coverage.installed');
    expect(rows[1]).toHaveTextContent('health.offline');
    expect(rows[1]).toHaveTextContent('coverage.notInstalled');
    expect(rows[1]).not.toHaveTextContent('coverage.backend');
    expect(screen.getByTestId('tls-agent-coverage')).not.toHaveTextContent('coverage.provisional'); // lot T3.1: read from domainId
    expect(screen.queryByRole('button')).toBeNull();
    expect(st.calls).toBe(1); // one request for both
  });

  it('not covered: neither the mark nor the list', async () => {
    st.coverage = { other: [cov()] };
    renderIt(<><AgentCoverageMark domainId="d1" /><DomainAgentCoverage domainId="d1" /><span data-testid="done" /></>);
    await screen.findByTestId('done');
    await vi.waitFor(() => expect(st.calls).toBe(1));
    expect(screen.queryByTestId('tls-termination-agent')).toBeNull();
    expect(screen.queryByTestId('tls-agent-coverage')).toBeNull();
  });
});
