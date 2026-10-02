// SPDX-License-Identifier: AGPL-3.0-or-later
/** W3: the instance WAF tab is a read-only summary with a door to /waf/:id — no WAF mutation here. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import WafSummaryTab from './WafSummaryTab';
import type { TraefikInstance } from '../../types/models';

const api = vi.hoisted(() => ({ getWafStatus: vi.fn(async () => ({ data: { enabled: true, status: 'RUNNING', network: 'cd-ctrl-beta' } })) }));
vi.mock('../../services/api', () => ({ traefikApi: api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const base = {
  id: 'i1', name: 'beta', role: 'DISPATCHER', containerName: 'traefik-beta',
  wafEnabled: true, wafContainerName: 'waf-beta', wafMode: 'DETECT', wafLevel: 'HIGH',
  entryPoints: [{ name: 'web', port: 80, routingMode: 'HTTP' }],
} as unknown as TraefikInstance;

const renderTab = (instance: TraefikInstance) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><WafSummaryTab instance={instance} /></MemoryRouter>
  </QueryClientProvider>
);

describe('WafSummaryTab', () => {
  beforeEach(() => { api.getWafStatus.mockClear(); });

  it('enabled: real status, read-only mode/level/network, Manage link, and NO edit control', async () => {
    renderTab(base);
    expect(await screen.findByText('waf.statusRunning')).toBeInTheDocument();
    expect(screen.getByLabelText('containers:waf.mode')).toBeDisabled();
    expect(screen.getByLabelText('containers:waf.mode')).toHaveValue('DETECT');
    expect(screen.getByLabelText('containers:waf.paranoiaLevel')).toHaveValue('HIGH');
    expect(await screen.findByText('cd-ctrl-beta')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /containers:waf.manageOnPage/ })).toHaveAttribute('href', '/waf/i1');
    // Nothing that mutates: no save, no deploy/redeploy/remove, no exclusions editor.
    expect(screen.queryByText('common:save')).toBeNull();
    expect(screen.queryByText(/waf:overview.actionUndeploy|containers:waf.deployWaf|containers:redeploy/)).toBeNull();
    expect(screen.queryByText(/Rule Exclusions/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('not enabled: explanatory summary and the Manage link only (no enable mutation here)', () => {
    renderTab({ ...base, wafEnabled: false, wafContainerName: null } as unknown as TraefikInstance);
    expect(screen.getByText('containers:waf.notEnabledTitle')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /containers:waf.manageOnPage/ })).toHaveAttribute('href', '/waf/i1');
    expect(screen.queryByText('containers:waf.enableCta')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(api.getWafStatus).not.toHaveBeenCalledWith('i1');
  });
});
