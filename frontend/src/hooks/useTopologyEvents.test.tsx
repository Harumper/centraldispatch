// SPDX-License-Identifier: AGPL-3.0-or-later
/** SSE Lot 2: the hook maps topology events to query-key invalidations, catches up with a full invalidation after a reconnect (not on the first open), retries a permanent close, and closes on unmount. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useTopologyEvents, keysForModels, TOPOLOGY_KEYS, TOPOLOGY_EVENTS_URL, RETRY_AFTER_CLOSE_MS } from './useTopologyEvents';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static readonly CLOSED = 2;
  readyState = 1;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, Array<(e: MessageEvent) => void>>();
  close = vi.fn();
  constructor(public url: string) { FakeEventSource.instances.push(this); }
  addEventListener(type: string, cb: (e: MessageEvent) => void) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]); }
  emit(type: string, data: unknown) { for (const cb of this.listeners.get(type) ?? []) cb({ data: JSON.stringify(data) } as MessageEvent); }
}
const factory = (url: string) => new FakeEventSource(url) as unknown as EventSource;
const keysOf = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => ((c[0] as { queryKey: string[] }).queryKey).join('/')).sort();

describe('keysForModels', () => {
  it('maps models to the query keys that render them; unknown model → every topology key', () => {
    expect(keysForModels(['Domain'])).toEqual([['domains']]);
    expect(keysForModels(['TraefikInstance', 'EntryPoint'])).toEqual([['traefik-instances']]);
    expect(keysForModels(['Route'])).toEqual([['services'], ['domains']]);
    expect(keysForModels(['Backend', 'ServiceBackend', 'Service'])).toEqual([['services'], ['domains']]);
    expect(keysForModels(['CanvasState'])).toEqual([['canvas-state']]);
    expect(keysForModels(['SomethingNew'])).toEqual(TOPOLOGY_KEYS);
    expect(keysForModels([])).toEqual([]);
    expect(TOPOLOGY_EVENTS_URL).toMatch(/\/api\/traefik\/events$/);
  });
});

describe('useTopologyEvents', () => {
  beforeEach(() => { FakeEventSource.instances = []; vi.stubGlobal('EventSource', FakeEventSource); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const setup = () => {
    const client = new QueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const hook = renderHook(() => useTopologyEvents(true, factory), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    return { client, spy, hook, es: FakeEventSource.instances[0] };
  };

  it('a topology event invalidates the keys of its models; the first open invalidates nothing', () => {
    const { spy, es } = setup();
    expect(es.url).toBe(TOPOLOGY_EVENTS_URL);
    act(() => es.onopen?.());
    expect(spy).not.toHaveBeenCalled();
    act(() => es.emit('topology', { models: ['Domain'], writes: 1, at: 1 }));
    expect(keysOf(spy)).toEqual(['domains']);
    spy.mockClear();
    act(() => es.emit('topology', { models: ['Route', 'TraefikInstance'], writes: 3, at: 2 }));
    expect(keysOf(spy)).toEqual(['domains', 'services', 'traefik-instances']);
  });

  it('after a drop, the re-open invalidates every topology key (catch-up); a malformed event invalidates everything too', () => {
    const { spy, es } = setup();
    act(() => es.onerror?.());
    expect(spy).not.toHaveBeenCalled();
    act(() => es.onopen?.());
    expect(keysOf(spy)).toEqual(['canvas-state', 'domains', 'services', 'traefik-instances']);
    spy.mockClear();
    act(() => { for (const cb of es.listeners.get('topology') ?? []) cb({ data: 'not json' } as MessageEvent); });
    expect(keysOf(spy)).toEqual(['canvas-state', 'domains', 'services', 'traefik-instances']);
  });

  it('a permanent close is retried after 30 s with a fresh source; unmount closes and cancels the retry', () => {
    vi.useFakeTimers();
    const { es, hook } = setup();
    es.readyState = FakeEventSource.CLOSED;
    act(() => es.onerror?.());
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(RETRY_AFTER_CLOSE_MS); });
    expect(FakeEventSource.instances).toHaveLength(2);
    const second = FakeEventSource.instances[1];
    second.readyState = FakeEventSource.CLOSED;
    act(() => second.onerror?.());
    hook.unmount();
    expect(second.close).toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(RETRY_AFTER_CLOSE_MS * 2); });
    expect(FakeEventSource.instances).toHaveLength(2); // retry cancelled
  });

  it('disabled → no connection', () => {
    const client = new QueryClient();
    renderHook(() => useTopologyEvents(false, factory), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    expect(FakeEventSource.instances).toHaveLength(0);
  });
});
