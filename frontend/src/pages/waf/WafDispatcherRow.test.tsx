/** W1: the row's details control is a link to /waf/:id; the dispatcher name still links to the instance page. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafDispatcherRow from './WafDispatcherRow';
import type { TraefikInstance } from '../../types/models';

vi.mock('../../services/api', () => ({ traefikApi: {} }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));

const instance = { id: 'i1', name: 'corp-demo', role: 'DISPATCHER', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'MEDIUM', domains: [] } as unknown as TraefikInstance;

describe('WafDispatcherRow links', () => {
  it('details → /waf/:id, name → /containers/:id', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConfirmProvider><MemoryRouter><WafDispatcherRow instance={instance} /></MemoryRouter></ConfirmProvider>
      </QueryClientProvider>
    );
    expect(screen.getByRole('link', { name: 'waf:overview.details' })).toHaveAttribute('href', '/waf/i1');
    expect(screen.getByRole('link', { name: /corp-demo/ })).toHaveAttribute('href', '/containers/i1');
  });
});
