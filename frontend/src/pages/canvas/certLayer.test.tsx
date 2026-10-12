// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3a — the layer's toggle and data: off by default, nothing fetched; on, it reads the
 * cert-manager's health (the Master's TLS source) and the certificate inventory (failing renewals)
 * — database reads, never a TLS probe (no live endpoint called); remembered per browser.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useCertLayerState } from './certLayer';

const api = vi.hoisted(() => ({ getStatus: vi.fn(), inventory: vi.fn(), live: vi.fn(), certificate: vi.fn() }));
vi.mock('../../services/api', () => ({ certManagerApi: api }));

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

describe('useCertLayerState (lot UI-3a)', () => {
  beforeEach(() => {
    vi.clearAllMocks(); localStorage.removeItem('canvas-cert-layer');
    api.getStatus.mockResolvedValue({ alive: true, state: { active: true, summary: { masterTlsSource: 'CD_FILES' } } });
    api.inventory.mockResolvedValue([
      { id: 'c1', state: 'FAILING', challenge: 'HTTP01', owner: { kind: 'AGENT' }, cran: { domain: { id: 'd1', name: 'a' } } },
      { id: 'c4', state: 'VALID', challenge: 'DNS01', owner: { kind: 'CD' }, cran: { domain: { id: 'd1', name: 'a' } } },
      { id: 'c2', state: 'VALID', challenge: 'HTTP01', owner: { kind: 'CD' }, cran: { domain: { id: 'd2', name: 'b' } } },
      { id: 'c3', state: 'EXPIRED', challenge: 'DNS01', owner: { kind: 'CD' }, cran: { domain: null } },
    ]);
  });

  it('off by default: nothing fetched', () => {
    const { result } = renderHook(() => useCertLayerState(), { wrapper });
    expect(result.current.layer.on).toBe(false);
    expect([api.getStatus.mock.calls.length, api.inventory.mock.calls.length]).toEqual([0, 0]);
  });

  it('on: the Master\'s TLS source and the failing domains, from the health and the inventory — no live probe; remembered', async () => {
    const { result } = renderHook(() => useCertLayerState(), { wrapper });
    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.layer.masterTlsSource).toBe('CD_FILES'));
    await waitFor(() => expect([...result.current.layer.failing]).toEqual(['d1']));
    expect([api.live.mock.calls.length, api.certificate.mock.calls.length]).toEqual([0, 0]);
    expect([...result.current.layer.challengeByDomain!]).toEqual([['d1', 'DNS01'], ['d2', 'HTTP01']]); // UI-3b: CD's own row first
    expect(result.current.layer.status?.alive).toBe(true);
    expect(localStorage.getItem('canvas-cert-layer')).toBe('true');
    act(() => result.current.toggle());
    expect(result.current.layer.on).toBe(false);
  });
});
