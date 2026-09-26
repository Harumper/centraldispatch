/** C2 — the dashboard WAF tile counts RUNNING WAFs (same classification as /waf), shows the breakdown and links to /waf. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import WafStatTile from './WafStatTile';

const instances = [
  { id: 'a', name: 'allo', role: 'DISPATCHER', wafEnabled: true },
  { id: 'b', name: 'beta', role: 'DISPATCHER', wafEnabled: true },
  { id: 'c', name: 'gamma', role: 'DISPATCHER', wafEnabled: true },
  { id: 'd', name: 'delta', role: 'DISPATCHER', wafEnabled: false },
  { id: 'm', name: 'master', role: 'MASTER', wafEnabled: false },
];
const STATUS: Record<string, string> = { a: 'RUNNING', b: 'STOPPED', c: 'NOT_DEPLOYED' };
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstances: async () => ({ data: instances }),
    getWafStatus: async (id: string) => ({ data: { enabled: true, status: STATUS[id], network: null } }),
  },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${Object.values(o).join('/')}` : k) }) }));

describe('WafStatTile', () => {
  it('value = running WAFs; hint = protected/total, degraded (red), to deploy, inactive; card links to /waf', async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><WafStatTile /></MemoryRouter></QueryClientProvider>);
    await waitFor(() => expect(screen.getByTestId('waf-hint')).toHaveTextContent('dashboard:stats.wafProtected:1/4'));
    expect(screen.getByText('1')).toBeInTheDocument(); // running
    const hint = screen.getByTestId('waf-hint');
    expect(hint).toHaveTextContent('dashboard:stats.wafDegraded:1');
    expect(hint).toHaveTextContent('dashboard:stats.wafToDeploy:1');
    expect(hint).toHaveTextContent('dashboard:stats.wafInactive:1');
    expect(hint.querySelector('.text-red-400')).not.toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/waf');
    expect(screen.getByText('dashboard:stats.waf')).toBeInTheDocument();
  });
});
