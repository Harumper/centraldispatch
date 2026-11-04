// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 3 — the strict verification form: the probe pre-fills, a failing check must be confirmed explicitly. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StrictVerifyForm from './StrictVerifyForm';
import type { Service } from '../../types/models';

const api = vi.hoisted(() => ({ setTlsVerification: vi.fn(), list: vi.fn(async () => [{ id: 'anc', name: 'Lab CA', kind: 'CA', fingerprint: 'AA' }]), create: vi.fn() }));
vi.mock('../../services/api', () => ({ serviceApi: { setTlsVerification: api.setTlsVerification }, trustAnchorApi: { list: api.list, create: api.create } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const service = (over: Partial<Service> = {}) => ({
  id: 's1', name: 'nas', insecureSkipVerify: false,
  backends: [{ id: 'j1', backendId: 'b1', backend: { id: 'b1', name: 'nas', host: '10.0.0.5' }, port: 8443, protocol: 'https', weight: 1, healthy: true,
    tlsProbedAt: '2026-10-15T10:00:00.000Z', tlsSpeaks: true, tlsChainValid: false, tlsSans: ['nas.internal'] }],
  ...over,
}) as unknown as Service;
const renderIt = (s = service()) => render(<QueryClientProvider client={new QueryClient()}><StrictVerifyForm service={s} onRefresh={vi.fn()} /></QueryClientProvider>);

describe('StrictVerifyForm', () => {
  beforeEach(() => { api.setTlsVerification.mockReset(); });

  it('the probe pre-fills: the certificate names as suggestions, and « needs an anchor » when the public roots failed', async () => {
    renderIt();
    expect(screen.getByTestId('strict-needs-anchor')).toBeInTheDocument();
    fireEvent.click(screen.getByText('nas.internal'));
    expect(screen.getByTestId('strict-server-name')).toHaveValue('nas.internal');
    expect(await screen.findByText(/Lab CA/)).toBeInTheDocument();
  });

  it('a failing check (409) shows why and needs an explicit « apply anyway » (confirm: true)', async () => {
    api.setTlsVerification.mockRejectedValueOnce({ response: { data: { code: 'STRICT_VERIFY_FAILS', failures: [{ target: '10.0.0.5:8443', reason: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' }] } } });
    api.setTlsVerification.mockResolvedValueOnce({ data: { applied: 1, unchecked: [] } });
    renderIt();
    fireEvent.change(screen.getByTestId('strict-server-name'), { target: { value: 'nas.internal' } });
    await screen.findByText(/Lab CA/); // the anchors are loaded before one is picked
    fireEvent.change(screen.getByTestId('strict-anchor'), { target: { value: 'anc' } });
    fireEvent.click(screen.getByTestId('strict-save'));
    expect(await screen.findByTestId('strict-failures')).toHaveTextContent('UNABLE_TO_GET_ISSUER_CERT_LOCALLY');
    expect(api.setTlsVerification).toHaveBeenLastCalledWith('s1', { serverName: 'nas.internal', anchorId: 'anc', confirm: undefined });
    fireEvent.click(screen.getByTestId('strict-confirm'));
    await waitFor(() => expect(api.setTlsVerification).toHaveBeenLastCalledWith('s1', { serverName: 'nas.internal', anchorId: 'anc', confirm: true }));
  });

  it('agent removal: a leftover verifyByAgent on a junction shows no « set by the agent » note; the stored name is still shown', () => {
    const s = service();
    Object.assign(s.backends![0], { verifyServerName: 'nas.example.net', verifyByAgent: true });
    renderIt(s);
    expect(screen.queryByTestId('strict-by-agent')).toBeNull();
    expect(screen.getByTestId('strict-server-name')).toHaveValue('nas.example.net');
  });

  it('no https backend → nothing', () => {
    renderIt(service({ backends: [{ id: 'j2', backendId: 'b1', port: 80, protocol: 'http', weight: 1, healthy: true }] as never }));
    expect(screen.queryByTestId('strict-verify')).toBeNull();
  });
});

describe('brique 5-bis — from a skipped verification: ONE atomic, probe-confirmed save', () => {
  beforeEach(() => { api.setTlsVerification.mockReset(); });
  const fill = async () => {
    fireEvent.change(screen.getByTestId('strict-server-name'), { target: { value: 'nas.internal' } });
    await screen.findByText(/Lab CA/);
    fireEvent.change(screen.getByTestId('strict-anchor'), { target: { value: 'anc' } });
  };

  it('skip-verify on → the form says it, Save sends skipVerifyOff (one write), success says skip-verify is off', async () => {
    api.setTlsVerification.mockResolvedValueOnce({ data: { applied: 1, unchecked: [], skipVerifyTurnedOff: true } });
    const toast = (await import('react-hot-toast')).default as unknown as { success: ReturnType<typeof vi.fn> };
    renderIt(service({ insecureSkipVerify: true }));
    expect(screen.getByTestId('strict-atomic')).toHaveTextContent('strict.atomicNotice');
    expect(screen.getByTestId('strict-save')).toHaveTextContent('strict.saveAtomic');
    await fill();
    fireEvent.click(screen.getByTestId('strict-save'));
    await waitFor(() => expect(api.setTlsVerification).toHaveBeenCalledWith('s1', { serverName: 'nas.internal', anchorId: 'anc', confirm: undefined, skipVerifyOff: true }));
    expect(api.setTlsVerification).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('strict.skipTurnedOff'));
  });

  it('refused by the probe → the failures, and NO « apply anyway » (no override)', async () => {
    api.setTlsVerification.mockRejectedValueOnce({ response: { data: { code: 'STRICT_VERIFY_FAILS', noOverride: true, failures: [{ target: '10.0.0.5:8443', reason: 'DEPTH_ZERO_SELF_SIGNED_CERT' }] } } });
    renderIt(service({ insecureSkipVerify: true }));
    await fill();
    fireEvent.click(screen.getByTestId('strict-save'));
    expect(await screen.findByTestId('strict-failures')).toHaveTextContent('strict.failsNoOverride');
    expect(screen.queryByTestId('strict-confirm')).toBeNull();
  });

  it('unreachable → said (skip-verify stays on), no override either', async () => {
    api.setTlsVerification.mockRejectedValueOnce({ response: { data: { code: 'SKIP_VERIFY_OFF_UNREACHABLE', unreachable: ['10.0.0.5:8443'] } } });
    renderIt(service({ insecureSkipVerify: true }));
    await fill();
    fireEvent.click(screen.getByTestId('strict-save'));
    expect(await screen.findByTestId('strict-unreachable')).toBeInTheDocument();
    expect(screen.queryByTestId('strict-confirm')).toBeNull();
  });

  it('skip-verify off → the default save, no skipVerifyOff sent (unchanged)', async () => {
    api.setTlsVerification.mockResolvedValueOnce({ data: { applied: 1, unchecked: [] } });
    renderIt();
    expect(screen.queryByTestId('strict-atomic')).toBeNull();
    await fill();
    fireEvent.click(screen.getByTestId('strict-save'));
    await waitFor(() => expect(api.setTlsVerification).toHaveBeenCalledWith('s1', { serverName: 'nas.internal', anchorId: 'anc', confirm: undefined }));
  });
});
