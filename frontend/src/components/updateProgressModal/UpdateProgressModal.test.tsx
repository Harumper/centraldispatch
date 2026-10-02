// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Progress modal — the false "Connection lost" bug and its fix:
 *  - complete then server close (EventSource error) → SUCCESS shown, never "Connection lost";
 *  - the explicit `end` event closes the source; errors after it are ignored;
 *  - an error before the end → "Reconnecting…" (steps still shown), the replayed events then
 *    complete the job; "Connection lost" only after MAX_STREAM_ERRORS, and even then the final
 *    instance state is checked (running → success wording, not running → lost + retry).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import UpdateProgressModal, { MAX_STREAM_ERRORS } from './UpdateProgressModal';

const api = vi.hoisted(() => ({ getInstance: vi.fn(async () => ({ data: { id: 'i1', status: 'RUNNING' } })) }));
vi.mock('../../services/api', () => ({ traefikApi: { getInstance: api.getInstance } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSED = 2;
  readyState = 1;
  onopen: (() => void) | null = null; onmessage: ((e: MessageEvent) => void) | null = null; onerror: (() => void) | null = null;
  listeners = new Map<string, Array<() => void>>();
  close = vi.fn(() => { this.readyState = 2; });
  constructor(public url: string) { FakeEventSource.instances.push(this); }
  addEventListener(type: string, cb: () => void) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]); }
  message(data: unknown) { this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent); }
  end() { for (const cb of this.listeners.get('end') ?? []) cb(); }
  error(state = 0) { this.readyState = state; this.onerror?.(); }
}
const last = () => FakeEventSource.instances[FakeEventSource.instances.length - 1];
const renderIt = () => render(<QueryClientProvider client={new QueryClient()}><UpdateProgressModal instanceId="i1" instanceName="master" jobId="job-1" mode="recreate" onClose={vi.fn()} /></QueryClientProvider>);

describe('UpdateProgressModal — stream lifecycle', () => {
  beforeEach(() => { FakeEventSource.instances = []; vi.stubGlobal('EventSource', FakeEventSource); api.getInstance.mockClear(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('THE bug: complete, then the server closes (error) → success shown, no "Connection lost"; `end` closes the source', () => {
    renderIt();
    const es = last();
    act(() => { es.message({ step: 'stopping', status: 'done', message: 'stopped' }); es.message({ step: 'complete', status: 'done', message: 'Instance master recreated' }); });
    expect(screen.getByText(/updateProgress.recreateComplete/)).toBeInTheDocument();
    act(() => es.error(0));                   // what the browser fires on a plain server close
    expect(screen.queryByText('containers:updateProgress.connectionLost')).toBeNull();
    expect(screen.queryByTestId('connection-lost')).toBeNull();
    expect(screen.getByText(/updateProgress.recreateComplete/)).toBeInTheDocument();
    act(() => es.end());
    expect(es.close).toHaveBeenCalled();
    act(() => es.error(2));                   // noise after end: ignored
    expect(screen.queryByTestId('connection-lost')).toBeNull();
  });

  it('a drop before the end → "Reconnecting…" with the steps kept; replayed events then complete the job', () => {
    renderIt();
    const es = last();
    act(() => es.message({ step: 'stopping', status: 'done', message: 'stopped' }));
    act(() => es.error(0));                   // CONNECTING: EventSource retries by itself
    expect(screen.getByText('containers:updateProgress.reconnecting')).toBeInTheDocument();
    expect(screen.getByTestId('reconnecting')).toBeInTheDocument();
    expect(screen.queryByTestId('connection-lost')).toBeNull();
    act(() => { es.onopen?.(); es.message({ step: 'stopping', status: 'done', message: 'stopped' }); es.message({ step: 'complete', status: 'done', message: 'ok' }); es.end(); });
    expect(screen.getByText(/updateProgress.recreateComplete/)).toBeInTheDocument();
    expect(screen.queryByTestId('reconnecting')).toBeNull();
  });

  it('browser gave up (CLOSED) → re-opened after a delay with the same job; after MAX errors → lost, final state checked: running → success wording', async () => {
    vi.useFakeTimers();
    renderIt();
    const first = last();
    act(() => first.error(2));
    expect(screen.getByText('containers:updateProgress.reconnecting')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2_000); });
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(last().url).toMatch(/jobId=job-1/);
    for (let i = 0; i < MAX_STREAM_ERRORS; i++) act(() => last().error(0));
    expect(screen.getByTestId('connection-lost')).toBeInTheDocument();
    vi.useRealTimers();
    await waitFor(() => expect(api.getInstance).toHaveBeenCalledWith('i1'));
    // Shown twice on purpose: the header status and the panel body.
    expect((await screen.findAllByText('containers:updateProgress.verifiedRunning')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('containers:updateProgress.finalCheckDetail')).toBeInTheDocument();
  });

  it('lost and the instance is NOT running → explicit failure wording and the manual retry button', async () => {
    api.getInstance.mockResolvedValueOnce({ data: { id: 'i1', status: 'STOPPED' } });
    renderIt();
    for (let i = 0; i < MAX_STREAM_ERRORS; i++) act(() => last().error(0));
    expect((await screen.findAllByText('containers:updateProgress.verifiedNotRunning')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'containers:updateProgress.retryConnection' })).toBeInTheDocument();
  });
});
