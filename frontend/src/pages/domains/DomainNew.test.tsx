/**
 * Lot 1 ACME: the creation payload after the cleanup. Pinned so the backend
 * schema test (domain-schema.test.ts) can assert the exact same shape is
 * accepted — the dockerNetwork-style 400 must not recur.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import DomainNew from './DomainNew';

const api = vi.hoisted(() => ({ createDomain: vi.fn(async (d: Record<string, unknown>) => ({ data: { id: 'd1', ...d } })) }));
vi.mock('../../services/api', () => ({
  domainApi: { createDomain: api.createDomain },
  traefikApi: { getInstances: async () => ({ data: [] }) },
  dnsApi: { setupLocal: vi.fn() },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

/** Exactly what the cleaned form sends; the backend test pins the same object. */
export const EXPECTED_CREATE_PAYLOAD = {
  name: 'example.test', description: '', provider: 'MANUAL', traefikId: null,
  certificateType: 'LETSENCRYPT', wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true,
};

describe('DomainNew payload', () => {
  it('sends the domain without autoSync / ovhCredentialId (and with everything else unchanged)', async () => {
    sessionStorage.clear();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/domains/new']}>
          <Routes>
            <Route path="/domains/new" element={<DomainNew />} />
            <Route path="/domains/:id" element={<div data-testid="detail" />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await userEvent.type(screen.getByPlaceholderText('example.com'), 'example.test');
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    await waitFor(() => expect(api.createDomain).toHaveBeenCalledTimes(1));
    expect(api.createDomain).toHaveBeenCalledWith(EXPECTED_CREATE_PAYLOAD);
  });
});
