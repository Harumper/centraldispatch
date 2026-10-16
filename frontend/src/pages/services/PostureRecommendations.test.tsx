// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 5 — the recommendations in the service's Backends tab: « Fix… » only PRE-FILLS the brique 3 form;
 * the write goes through the guarded route (PUT /services/:id/tls-verification — it re-probes, 409 unless confirmed);
 * a skipped verification points to the General tab; a stale measure asks for a re-probe; the list chip opens them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import BackendTlsProbePanel from './BackendTlsProbePanel';
import PostureRecoChip from './PostureRecoChip';
import type { Service } from '../../types/models';

const api = vi.hoisted(() => ({
  probeTls: vi.fn(async () => ({ data: {} })),
  setTlsVerification: vi.fn(async () => ({ data: { applied: 1, unchecked: [] } })),
}));
vi.mock('../../services/api', () => ({ serviceApi: api, trustAnchorApi: { list: async () => [], create: vi.fn() }, settingsApi: { getSettings: async () => ({ data: { backendProbeFreshDays: 7 } }) } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.name ? `${k}:${o.name}` : k) }) }));

const fresh = new Date(Date.now() - 3_600_000).toISOString();
const be = { id: 'b1', name: 'nas', host: '10.0.0.5' };
const junction = (over: Record<string, unknown> = {}) => ({
  id: 'j1', backendId: 'b1', backend: be, port: 443, protocol: 'https', weight: 1, healthy: true, tlsProbedAt: fresh, tlsSpeaks: true, tlsChainValid: false,
  tlsAnswersClear: false, tlsProbeName: '10.0.0.5', tlsNotAfter: '2030-01-01T00:00:00.000Z', tlsVerifyError: 'ERR_TLS_CERT_ALTNAME_INVALID', tlsSans: ['nas.example.net'], ...over,
});
const svc = (over: Record<string, unknown> = {}, j: Record<string, unknown> = {}) => ({ id: 's1', name: 'web', insecureSkipVerify: false, backends: [junction(j)], ...over }) as unknown as Service;
function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; }
const renderPanel = (service: Service) => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/services/s1?tab=backends']}>
      <Routes><Route path="*" element={<><BackendTlsProbePanel service={service} onRefresh={vi.fn()} /><Where /></>} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>);

describe('PostureRecommendations', () => {
  beforeEach(() => vi.clearAllMocks());

  it('honesty alert → « Fix… » only pre-fills the form (nothing written); Save goes through the guarded route', async () => {
    renderPanel(svc());
    const item = screen.getByTestId('posture-reco-item');
    expect(item).toHaveAttribute('data-kind', 'claimOverstated');
    fireEvent.click(within(item).getByTestId('posture-reco-fix'));
    await waitFor(() => expect((screen.getByTestId('strict-server-name') as HTMLInputElement).value).toBe('nas.example.net'));
    expect(screen.getByTestId('strict-verify')).toHaveAttribute('data-prefilled', 'true');
    expect(api.setTlsVerification).not.toHaveBeenCalled(); // the recommender never writes
    fireEvent.click(screen.getByTestId('strict-save'));
    await waitFor(() => expect(api.setTlsVerification).toHaveBeenCalledWith('s1', { serverName: 'nas.example.net', anchorId: null, confirm: undefined }));
  });

  it('the guarded route refuses (409: the probe does not pass) → its failures shown, nothing forced', async () => {
    api.setTlsVerification.mockRejectedValueOnce({ response: { data: { code: 'STRICT_VERIFY_FAILS', failures: [{ target: '10.0.0.5:443', reason: 'DEPTH_ZERO_SELF_SIGNED_CERT' }] } } });
    renderPanel(svc());
    fireEvent.click(screen.getByTestId('posture-reco-fix'));
    await waitFor(() => expect(screen.getByTestId('strict-verify')).toHaveAttribute('data-prefilled', 'true'));
    fireEvent.click(screen.getByTestId('strict-save'));
    expect(await screen.findByTestId('strict-failures')).toHaveTextContent('DEPTH_ZERO_SELF_SIGNED_CERT');
    expect(api.setTlsVerification).toHaveBeenCalledTimes(1);
  });

  it('untrusted chain → « Fix… » opens the anchor editor (a private CA or a pin is needed)', async () => {
    renderPanel(svc({}, { tlsVerifyError: 'DEPTH_ZERO_SELF_SIGNED_CERT' }));
    fireEvent.click(screen.getByTestId('posture-reco-fix'));
    await waitFor(() => expect(screen.getByTestId('strict-pem').closest('details')).toHaveAttribute('open'));
  });

  it('verification skipped, chain valid → « verified reachable », the only step in the General tab; no write from here', async () => {
    renderPanel(svc({ insecureSkipVerify: true }, { tlsChainValid: true, tlsVerifyError: null }));
    const item = screen.getByTestId('posture-reco-item');
    expect(item).toHaveAttribute('data-kind', 'upgrade');
    expect(item).toHaveTextContent('reco.skipOffOnly');
    expect(screen.queryByTestId('posture-reco-fix')).toBeNull();
    fireEvent.click(within(item).getByTestId('posture-reco-general'));
    expect(screen.getByTestId('where')).toHaveTextContent('/services/s1?tab=general');
    expect(api.setTlsVerification).not.toHaveBeenCalled();
  });

  it('brique 5-bis: verification skipped + a name / anchor needed → « Apply… » pre-fills; Save is ONE atomic call (skipVerifyOff) — no two-step window', async () => {
    renderPanel(svc({ insecureSkipVerify: true }));
    const item = screen.getByTestId('posture-reco-item');
    expect(item).toHaveAttribute('data-kind', 'upgrade');
    expect(item).toHaveTextContent('reco.atomic');
    expect(within(item).queryByTestId('posture-reco-general')).toBeNull();
    fireEvent.click(within(item).getByTestId('posture-reco-apply'));
    await waitFor(() => expect((screen.getByTestId('strict-server-name') as HTMLInputElement).value).toBe('nas.example.net'));
    expect(api.setTlsVerification).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('strict-save'));
    await waitFor(() => expect(api.setTlsVerification).toHaveBeenCalledWith('s1', { serverName: 'nas.example.net', anchorId: null, confirm: undefined, skipVerifyOff: true }));
    expect(api.setTlsVerification).toHaveBeenCalledTimes(1);
  });

  it('stale measure → re-probe first (the brique 2-bis action); verified and fresh → no recommendation at all', async () => {
    const { unmount } = renderPanel(svc({}, { tlsProbedAt: '2020-01-01T00:00:00.000Z' }));
    expect(screen.getByTestId('posture-reco-item')).toHaveAttribute('data-kind', 'reprobe');
    fireEvent.click(screen.getByTestId('posture-reco-reprobe'));
    await waitFor(() => expect(api.probeTls).toHaveBeenCalledWith('s1'));
    unmount();
    renderPanel(svc({}, { tlsChainValid: true, tlsVerifyError: null }));
    expect(screen.queryByTestId('posture-reco')).toBeNull();
  });

  it('the list chip: alert or upgrade, a click opens the service\'s Backends tab; nothing when there is nothing upward', () => {
    const { rerender } = render(<MemoryRouter><PostureRecoChip serviceId="s1" summary="alert" /><Where /></MemoryRouter>);
    expect(screen.getByTestId('posture-reco-chip')).toHaveClass('badge-danger');
    fireEvent.click(screen.getByTestId('posture-reco-chip'));
    expect(screen.getByTestId('where')).toHaveTextContent('/services/s1?tab=backends');
    rerender(<MemoryRouter><PostureRecoChip serviceId="s1" summary={null} /></MemoryRouter>);
    expect(screen.queryByTestId('posture-reco-chip')).toBeNull();
  });
});
