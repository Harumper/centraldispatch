// SPDX-License-Identifier: AGPL-3.0-or-later
/** Recreate from the canvas: the B4 confirmation, POST recreate, the progress modal in recreate mode, and on close the invalidation that clears the "Recreate required" badge. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCanvasRecreate } from './useCanvasRecreate';

const h = vi.hoisted(() => ({
  confirm: vi.fn(async (_o: unknown) => true),
  recreate: vi.fn(async (_id: string) => ({ data: { jobId: 'job-1', message: 'started' } })),
  modalProps: [] as Array<Record<string, unknown>>,
}));
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => h.confirm }));
vi.mock('../../services/api', () => ({ traefikApi: { recreate: h.recreate } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));
vi.mock('../../components/updateProgressModal', () => ({ default: (props: Record<string, unknown>) => { h.modalProps.push(props); return <div data-testid="progress-modal"><button onClick={props.onClose as () => void}>close</button></div>; } }));

const SEL = { instanceId: 'i1', target: 'traefik' as const, title: 'master', subtitle: 'MASTER' };
function Harness() {
  const { recreate, pending, modal } = useCanvasRecreate();
  return <div><button onClick={() => recreate(SEL)} disabled={pending}>go</button>{modal}</div>;
}

describe('useCanvasRecreate', () => {
  beforeEach(() => { h.confirm.mockClear(); h.recreate.mockClear(); h.modalProps.length = 0; });

  it('confirm (B4 text, instance name) → POST recreate → progress modal in recreate mode → close invalidates version + instances', async () => {
    const client = new QueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>);
    await userEvent.click(screen.getByText('go'));
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'containers:recreateTitle', message: 'containers:recreateConfirm:{"name":"master"}', confirmLabel: 'containers:recreate', variant: 'warning' }));
    expect(h.recreate).toHaveBeenCalledWith('i1');
    await screen.findByTestId('progress-modal');
    expect(h.modalProps[0]).toMatchObject({ instanceId: 'i1', instanceName: 'master', jobId: 'job-1', mode: 'recreate' });
    await userEvent.click(screen.getByText('close'));
    await waitFor(() => expect(screen.queryByTestId('progress-modal')).toBeNull());
    expect(spy).toHaveBeenCalledWith({ queryKey: ['traefik-instance-version', 'i1'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['traefik-instances'] });
  });

  it('cancelled confirmation → no request, no modal', async () => {
    h.confirm.mockResolvedValueOnce(false);
    render(<QueryClientProvider client={new QueryClient()}><Harness /></QueryClientProvider>);
    await userEvent.click(screen.getByText('go'));
    expect(h.recreate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('progress-modal')).toBeNull();
  });
});
