// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../services/api', () => ({ traefikApi: {}, domainApi: {}, serviceApi: {} }));
import { canvasInstancesQuery, canvasDomainsQuery, canvasServicesQuery, CANVAS_REFETCH_MS } from './canvasQueries';

describe('canvas queries', () => {
  it('safety net under the SSE stream: the three canvas list queries poll every 5 min and refetch on window focus', () => {
    expect(CANVAS_REFETCH_MS).toBe(300_000);
    for (const q of [canvasInstancesQuery, canvasDomainsQuery, canvasServicesQuery]) { expect(q.refetchInterval).toBe(300_000); expect(q.refetchOnWindowFocus).toBe(true); }
    expect(canvasInstancesQuery.queryKey).toEqual(['traefik-instances', 'topology']);
    expect(canvasDomainsQuery.queryKey).toEqual(['domains']);
    expect(canvasServicesQuery.queryKey).toEqual(['services']);
  });
});
