import { describe, it, expect, vi } from 'vitest';
vi.mock('../../services/api', () => ({ traefikApi: {}, domainApi: {}, serviceApi: {} }));
import { canvasInstancesQuery, canvasDomainsQuery, canvasServicesQuery, CANVAS_REFETCH_MS } from './canvasQueries';

describe('canvas queries', () => {
  it('the three canvas list queries refetch every 60 s (the canvas is no longer frozen at page load)', () => {
    expect(CANVAS_REFETCH_MS).toBe(60_000);
    for (const q of [canvasInstancesQuery, canvasDomainsQuery, canvasServicesQuery]) expect(q.refetchInterval).toBe(60_000);
    expect(canvasInstancesQuery.queryKey).toEqual(['traefik-instances']);
    expect(canvasDomainsQuery.queryKey).toEqual(['domains']);
    expect(canvasServicesQuery.queryKey).toEqual(['services']);
  });
});
