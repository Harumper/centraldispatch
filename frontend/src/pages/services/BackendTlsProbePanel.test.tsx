// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 2-bis — the service's Backends tab: the measured TLS facts per junction and the « Re-probe » action. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import BackendTlsProbePanel from './BackendTlsProbePanel';
import JunctionProbeFacts from './JunctionProbeFacts';
import type { Service } from '../../types/models';

const api = vi.hoisted(() => ({ probeTls: vi.fn(async () => ({ data: { probed: 2, junctions: [] } })) }));
vi.mock('../../services/api', () => ({ serviceApi: api, trustAnchorApi: { list: async () => [] }, settingsApi: { getSettings: async () => ({ data: {} }) } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, string>) => (o?.name !== undefined ? `${k}:${o.name}` : k) }) }));

const be = { id: 'b1', name: 'nas', host: 'nas.example.net' };
const service = {
  id: 's1', name: 'web', backends: [
    { id: 'j1', backendId: 'b1', backend: be, port: 443, protocol: 'https', weight: 1, healthy: true,
      tlsProbedAt: '2026-10-15T10:00:00.000Z', tlsSpeaks: true, tlsChainValid: false, tlsAnswersClear: false, tlsProbeName: 'nas.example.net', tlsIssuer: 'Self CA', tlsNotAfter: '2027-01-01T00:00:00.000Z', tlsVerifyError: 'SELF_SIGNED_CERT_IN_CHAIN' },
    { id: 'j2', backendId: 'b1', backend: be, port: 80, protocol: 'http', weight: 1, healthy: true, tlsProbedAt: null, tlsProbeError: 'connect ECONNREFUSED' },
  ],
} as unknown as Service;
const renderIt = (onRefresh = vi.fn()) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><BackendTlsProbePanel service={service} onRefresh={onRefresh} /></MemoryRouter></QueryClientProvider>);

describe('BackendTlsProbePanel', () => {
  it('shows what CD measured per junction — speaks TLS, chain not valid for the name, the reason; a never-probed one says so (lot E: in each junction\'s row)', () => {
    render(<>{service.backends!.map((j) => <JunctionProbeFacts key={j.id} j={j} />)}</>);
    const [probed, never] = screen.getAllByTestId('tls-probe-junction');
    expect(within(probed).getByText('tlsProbe.speaks : tlsProbe.yes')).toHaveClass('badge-success');
    expect(within(probed).getByText(/tlsProbe.chainValid:nas.example.net/)).toHaveClass('badge-warning');
    expect(within(probed).getByText(/SELF_SIGNED_CERT_IN_CHAIN/)).toBeInTheDocument();
    expect(within(never).getByText('tlsProbe.never')).toBeInTheDocument();
    expect(within(never).getByText('tlsProbe.lastError')).toBeInTheDocument();
  });
  it('« Re-probe » calls the forced probe of this service, then refreshes', async () => {
    const onRefresh = vi.fn();
    renderIt(onRefresh);
    fireEvent.click(screen.getByTestId('tls-reprobe'));
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(api.probeTls).toHaveBeenCalledWith('s1');
  });
  it('lot E — the panel no longer repeats the junctions (their facts are in the rows): its own titled section, then the others', () => {
    renderIt();
    expect(screen.queryByTestId('tls-probe-junction')).toBeNull();
    expect(screen.getByRole('heading', { name: 'tlsProbe.title' })).toBeInTheDocument();
  });
});
