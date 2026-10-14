// SPDX-License-Identifier: AGPL-3.0-or-later
/** T3 — cd-certs' node data: with the layer (global view), and ALWAYS on a domain view (its status read for it). */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCertManagerNode } from './useCertManagerNode';
import type { CertLayer } from './certLayer';

const status = { alive: true, state: { active: true, summary: { failing: [], pendingJobs: 0, masterTlsSource: 'CD_FILES', directory: 'https://acme' } }, certificates: [], jobs: [] };
const getStatus = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ certManagerApi: { getStatus } }));

const off: CertLayer = { on: false, masterTlsSource: null, failing: new Set() };
const run = (layer: CertLayer, domainView: boolean) => renderHook(() => useCertManagerNode(layer, domainView), {
  wrapper: ({ children }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>,
});

describe('useCertManagerNode', () => {
  it('global view, layer off: no cd-certs, no request', () => {
    getStatus.mockReset().mockResolvedValue(status);
    expect(run(off, false).result.current).toBeNull();
    expect(getStatus).not.toHaveBeenCalled();
  });
  it('domain view, layer OFF: cd-certs anyway — its status read for this view', async () => {
    getStatus.mockReset().mockResolvedValue(status);
    const { result } = run(off, true);
    await waitFor(() => expect(result.current).toMatchObject({ alive: true, active: true, masterTlsSource: 'CD_FILES' }));
  });
  it('layer on: the layer\'s status (no second request)', () => {
    getStatus.mockReset();
    const { result } = run({ ...off, on: true, status: status as never }, true);
    expect(result.current).toMatchObject({ active: true });
    expect(getStatus).not.toHaveBeenCalled();
  });
});
