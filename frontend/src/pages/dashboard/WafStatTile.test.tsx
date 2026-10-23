// SPDX-License-Identifier: AGPL-3.0-or-later
/** Dashboard WAF tile: same format as the other tiles (title + count + icon), counts RUNNING WAFs, red when one is degraded, links to /waf. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import WafStatTile from './WafStatTile';

const instances = [
  { id: 'a', parentId: 'm', name: 'allo', role: 'DISPATCHER', wafEnabled: true },
  { id: 'b', parentId: 'm', name: 'beta', role: 'DISPATCHER', wafEnabled: true },
  { id: 'c', parentId: 'm', name: 'gamma', role: 'DISPATCHER', wafEnabled: true },
  { id: 'd', parentId: 'm', name: 'delta', role: 'DISPATCHER', wafEnabled: false },
  { id: 'm', name: 'master', role: 'MASTER', wafEnabled: false },
  { id: 's', parentId: null, name: 'solo', role: 'DISPATCHER', wafEnabled: true }, // form B: no Master → no WAF unit, never counted (its status not even asked)
];
const STATUS: Record<string, string> = { a: 'RUNNING', b: 'STOPPED', c: 'NOT_DEPLOYED', s: 'RUNNING' };
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstances: async () => ({ data: instances }),
    getWafStatus: async (id: string) => ({ data: { enabled: true, status: STATUS[id], network: null } }),
  },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe('WafStatTile', () => {
  it('title + running count + icon only (no hint line), red because one WAF is degraded, card links to /waf', async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><WafStatTile /></MemoryRouter></QueryClientProvider>);
    await waitFor(() => expect(screen.getByText('1')).toBeInTheDocument()); // one RUNNING out of a/b/c
    expect(screen.getByText('dashboard:stats.waf')).toBeInTheDocument();
    expect(screen.queryByTestId('waf-hint')).toBeNull();
    const card = screen.getByTestId('stat-card');
    expect(card.textContent).toBe('dashboard:stats.waf1'); // nothing but title and count
    expect(card.className).toContain('hover:border-cat-red-border'); // tile identity on the category token
    expect(screen.getByRole('link')).toHaveAttribute('href', '/waf');
  });
});
