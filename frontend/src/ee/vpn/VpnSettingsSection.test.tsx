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
  caExpiresAt: null, nodeAddress: null, nodeExpiresAt: null, listenPort: 4242, publicPort: 4242, serviceEnabled: false, container: 'absent', relay: 'absent', stackError: null, interfaceUp: null,
  remoteBackendCount: 0, rangeLocked: false,
};
const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), preflight: vi.fn(), reload: vi.fn(), checkEndpoint: vi.fn(), start: vi.fn(), stop: vi.fn() }));
vi.mock('./vpnApi', () => ({ vpnApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><VpnSettingsSection /></QueryClientProvider>);
/**
 * C5-bis: the range field exists BEFORE the view is loaded; the view then seeds it. Waiting for the field only
 * let a test clear it, then the seed land, then the typing append (« 10.88.0.0/1610.0.0.0/8 ») — under load.
 * Wait for the seeded VALUE (the loaded state), never the bare element.
 */
const seededRange = async (value = base.cidr) => {
  const input = await screen.findByLabelText('VPN address range');
  await waitFor(() => expect(input).toHaveValue(value));
  return input;
};

beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });

describe('VpnSettingsSection', () => {
  it('not activated: status not running, NO docker command to type, CA not generated, button "Activate the VPN", UDP 4242 prerequisite', async () => {
    api.get.mockResolvedValue(base);
    renderIt();
    expect(await screen.findByTestId('vpn-status')).toHaveTextContent('Not running');
    expect(screen.queryByText(/docker compose/)).toBeNull();
    expect(screen.queryByTestId('vpn-service')).toBeNull();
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
    const input = await seededRange();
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
    const input = await seededRange();
    await userEvent.clear(input); await userEvent.type(input, '100.96.0.0/16');
    await userEvent.click(screen.getByRole('button', { name: 'Activate the VPN' }));
    expect(await screen.findByTestId('vpn-preflight-ko')).toHaveTextContent('Tailscale');
  });

  it('remote backends exist: the range is FROZEN (disabled + why); changing the endpoint warns about them', async () => {
    api.get.mockResolvedValue({ ...base, initialized: true, publicHost: 'old.example.test', remoteBackendCount: 2, rangeLocked: true });
    renderIt();
    const input = await seededRange(); // the lock comes with the loaded view, like the value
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

  it('J5: activated but stopped → « Start the VPN service » brings both containers up (no docker command)', async () => {
    const on = { ...base, initialized: true, nodeAddress: '10.88.0.1/16', caExpiresAt: '2031-10-06T00:00:00Z' };
    api.get.mockResolvedValue(on);
    api.start.mockResolvedValue({ ...on, serviceEnabled: true, container: 'running', relay: 'running', interfaceUp: true });
    renderIt();
    expect(await screen.findByTestId('vpn-status')).toHaveTextContent('The VPN service is stopped');
    await userEvent.click(screen.getByRole('button', { name: 'Start the VPN service' }));
    await waitFor(() => expect(api.start).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: 'Stop the VPN service' })).toBeInTheDocument();
    expect(screen.getByTestId('vpn-status')).toHaveTextContent(/VPN service\s*Running/);
    expect(screen.getByTestId('vpn-status')).toHaveTextContent(/Enrollment relay\s*Running/);
  });

  it('J5: running → « Stop the VPN service »; a failure to start is shown as it is', async () => {
    const on = { ...base, initialized: true, nodeAddress: '10.88.0.1/16', serviceEnabled: true, container: 'absent' as const, relay: 'absent' as const, stackError: 'pull access denied for nebulaoss/nebula' };
    api.get.mockResolvedValue(on);
    api.stop.mockResolvedValue({ ...on, serviceEnabled: false, stackError: null });
    renderIt();
    expect(await screen.findByTestId('vpn-stack-error')).toHaveTextContent('The VPN service could not start: pull access denied for nebulaoss/nebula');
    await userEvent.click(screen.getByRole('button', { name: 'Stop the VPN service' }));
    await waitFor(() => expect(api.stop).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: 'Start the VPN service' })).toBeInTheDocument();
    expect(screen.queryByTestId('vpn-stack-error')).toBeNull();
  });

  it('containment E1: the stack is declared once with compose (the exact command shown); a stack created by an older version is flagged', async () => {
    const on = { ...base, initialized: true, nodeAddress: '10.88.0.1/16', serviceEnabled: true, container: 'running' as const, relay: 'running' as const };
    api.get.mockResolvedValue({ ...on, stackLegacy: true });
    renderIt();
    expect(await screen.findByTestId('vpn-service')).toHaveTextContent('docker compose --profile vpn create vpn vpn-enroll');
    expect(screen.getByTestId('vpn-stack-legacy')).toHaveTextContent('created by a previous version');
  });
});

