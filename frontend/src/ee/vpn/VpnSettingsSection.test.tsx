// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN settings (L1): live status, preflight warnings, activate vs save, server-side refusal shows the preflight. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '../../i18n';
import i18n from '../../i18n';
import VpnSettingsSection from './VpnSettingsSection';
import type { VpnView } from './vpnApi';

const base: VpnView = {
  cidr: '10.88.0.0/16', publicHost: null, suggestedHost: 'vpn.cd-domain.test', suggestionSource: 'host', hostAlternatives: ['vpn.other.test'], initialized: false,
  caExpiresAt: null, nodeAddress: null, nodeExpiresAt: null, listenPort: 4242, publicPort: 4242, container: 'absent', interfaceUp: null,
  remoteBackendCount: 0, rangeLocked: false,
};
const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), preflight: vi.fn(), reload: vi.fn(), checkEndpoint: vi.fn() }));
vi.mock('./vpnApi', () => ({ vpnApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><VpnSettingsSection /></QueryClientProvider>);

beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });

describe('VpnSettingsSection', () => {
  it('not activated: status says not started + how to start it, CA not generated, button "Activate the VPN", UDP 4242 prerequisite', async () => {
    api.get.mockResolvedValue(base);
    renderIt();
    expect(await screen.findByTestId('vpn-status')).toHaveTextContent('Not started');
    expect(screen.getByText(/docker compose --profile vpn up -d/)).toBeInTheDocument();
    expect(screen.getByTestId('vpn-status')).toHaveTextContent('Not generated yet');
    expect(screen.getByRole('button', { name: 'Activate the VPN' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('UDP port 4242');
  });

  it('preflight: conflicts with the host and Docker are listed', async () => {
    api.get.mockResolvedValue(base);
    api.preflight.mockResolvedValue({ valid: false, problem: null, hostRoutesChecked: true, conflicts: [
      { source: 'host', name: 'ens19', cidr: '10.0.42.0/24' }, { source: 'docker', name: 'proj_net', cidr: '10.0.0.0/16' },
    ] });
    renderIt();
    const input = await screen.findByLabelText('VPN address range');
    await userEvent.clear(input); await userEvent.type(input, '10.0.0.0/8');
    await userEvent.click(screen.getByRole('button', { name: 'Check the range' }));
    const ko = await screen.findByTestId('vpn-preflight-ko');
    expect(ko).toHaveTextContent('Overlaps 10.0.42.0/24 on the host (ens19).');
    expect(ko).toHaveTextContent('Overlaps the Docker network proj_net (10.0.0.0/16).');
    expect(api.preflight).toHaveBeenCalledWith('10.0.0.0/8');
  });

  it('activate: sends range + endpoint (dedicated vpn.<zone> suggestion), then shows the generated state', async () => {
    api.get.mockResolvedValue(base);
    api.save.mockResolvedValue({ ...base, initialized: true, caExpiresAt: '2031-10-06T00:00:00Z', nodeAddress: '10.88.0.1/16', container: 'running', interfaceUp: true, publicHost: 'vpn.cd-domain.test' });
    renderIt();
    api.checkEndpoint.mockResolvedValue({ host: 'vpn.cd-domain.test', port: 4242, resolved: ['203.0.113.10'], publicIp: '203.0.113.10', proxy: null, verdict: 'ok' });
    await userEvent.click(await screen.findByRole('button', { name: 'Use vpn.cd-domain.test' }));
    await userEvent.click(screen.getByRole('button', { name: 'Activate the VPN' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith({ cidr: '10.88.0.0/16', publicHost: 'vpn.cd-domain.test' }));
    expect(await screen.findByText('10.88.0.1/16')).toBeInTheDocument();
    expect(screen.getByTestId('vpn-status')).toHaveTextContent('Running');
    expect(screen.getByRole('button', { name: /Reload the VPN service/ })).toBeInTheDocument();
  });

  it('a range refused by the server displays its preflight', async () => {
    api.get.mockResolvedValue(base);
    api.save.mockRejectedValue({ response: { data: { error: 'Invalid VPN range', preflight: { valid: false, problem: 'cgnat', conflicts: [], hostRoutesChecked: true } } } });
    renderIt();
    const input = await screen.findByLabelText('VPN address range');
    await userEvent.clear(input); await userEvent.type(input, '100.96.0.0/16');
    await userEvent.click(screen.getByRole('button', { name: 'Activate the VPN' }));
    expect(await screen.findByTestId('vpn-preflight-ko')).toHaveTextContent('Tailscale');
  });

  it('remote backends exist: the range is FROZEN (disabled + why); changing the endpoint warns about them', async () => {
    api.get.mockResolvedValue({ ...base, initialized: true, publicHost: 'old.example.test', remoteBackendCount: 2, rangeLocked: true });
    renderIt();
    const input = await screen.findByLabelText('VPN address range');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Check the range' })).toBeDisabled();
    expect(screen.getByTestId('vpn-range-locked')).toHaveTextContent('2 remote backends exist');
    expect(screen.queryByTestId('vpn-endpoint-warning')).toBeNull();
    const endpoint = screen.getByLabelText('Public name (DNS)');
    await userEvent.clear(endpoint); await userEvent.type(endpoint, 'new.example.test');
    expect(screen.getByTestId('vpn-endpoint-warning')).toHaveTextContent('keep the old name');
  });

  it('E1: the suggestion is a DEDICATED name to create (source shown, other zones offered), never a DynHost', async () => {
    api.get.mockResolvedValue(base);
    renderIt();
    const box = await screen.findByTestId('vpn-endpoint-suggestion');
    expect(box).toHaveTextContent('Use vpn.cd-domain.test');
    expect(box).toHaveTextContent('the domain you reach CentralDispatch with');
    expect(box).toHaveTextContent('DNS only (not proxied)');
    expect(box).not.toHaveTextContent('DynHost');
    expect(screen.getByRole('button', { name: 'vpn.other.test' })).toBeInTheDocument();
  });
  it('E1: endpoint check — proxied (Cloudflare) and mismatch warn; ok confirms; saving is never blocked', async () => {
    api.get.mockResolvedValue({ ...base, initialized: true, publicHost: 'app.cd-domain.test' });
    renderIt();
    api.checkEndpoint.mockResolvedValueOnce({ host: 'app.cd-domain.test', port: 4242, resolved: ['104.21.3.4'], publicIp: null, proxy: 'cloudflare', verdict: 'proxied' });
    await userEvent.click(await screen.findByRole('button', { name: 'Check the endpoint' }));
    expect(await screen.findByTestId('vpn-endpoint-check')).toHaveTextContent("is proxied (Cloudflare: 104.21.3.4) — the VPN's UDP will not pass");
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    api.checkEndpoint.mockResolvedValueOnce({ host: 'app.cd-domain.test', port: 4242, resolved: ['198.51.100.7'], publicIp: '203.0.113.10', proxy: null, verdict: 'mismatch' });
    await userEvent.click(screen.getByRole('button', { name: 'Check the endpoint' }));
    expect(await screen.findByText(/does not point to your public IP: it resolves to 198.51.100.7, your public IP is 203.0.113.10/)).toBeInTheDocument();
  });

  it('ports: the field takes the NAME only; the port is shown read-only from the .env (remap explained)', async () => {
    api.get.mockResolvedValue({ ...base, initialized: true, publicHost: 'vpn.cd-domain.test', listenPort: 4245, publicPort: 443 });
    renderIt();
    expect(await screen.findByTestId('vpn-public-port')).toHaveTextContent(':443');
    expect(screen.getByTestId('vpn-port-info')).toHaveTextContent('Machines dial UDP port 443 (VPN_PUBLIC_PORT); your router must map it to port 4245');
    expect(screen.getByRole('note')).toHaveTextContent('map external UDP port 443 to port 4245');
    expect(screen.getByLabelText('Public name (DNS)')).toHaveValue('vpn.cd-domain.test');
    expect(screen.getByRole('button', { name: 'Check the endpoint' })).toBeEnabled();
  });
});
