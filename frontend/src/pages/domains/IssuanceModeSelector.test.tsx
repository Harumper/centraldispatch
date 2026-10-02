// SPDX-License-Identifier: AGPL-3.0-or-later
/** L3 issuance selector: hub by default, direct issuance shows the credential picker (any provider) and the zone check, hidden for HTTP_PER_HOST and internal domains, the three credential notions named. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import IssuanceModeSelector from './IssuanceModeSelector';

const api = vi.hoisted(() => ({
  getCredentials: vi.fn(async () => ({ data: [{ id: 'ovh1', name: 'hub', provider: 'OVH', endpoint: 'ovh-eu' }, { id: 'cf1', name: 'cf-main', provider: 'CLOUDFLARE', endpoint: null }] })),
  checkDelegation: vi.fn(async (_n: string, _c?: string | null): Promise<{ data: { name: string; mode: 'direct'; provider: string; zone: string | null; inAccount: boolean; warning: string | null } }> => ({ data: { name: 'app.cf.example', mode: 'direct', provider: 'CLOUDFLARE', zone: 'cf.example', inAccount: true, warning: null } })),
}));
vi.mock('../../services/api', () => ({ ovhApi: { getCredentials: api.getCredentials }, domainApi: { checkDelegation: api.checkDelegation } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

const renderIt = (props: Partial<Parameters<typeof IssuanceModeSelector>[0]> = {}) => {
  const onChange = vi.fn();
  const utils = render(<QueryClientProvider client={new QueryClient()}><IssuanceModeSelector domainName="app.cf.example" certMode="DNS_WILDCARD" value="" onChange={onChange} {...props} /></QueryClientProvider>);
  return { onChange, ...utils };
};

describe('IssuanceModeSelector', () => {
  beforeEach(() => { api.checkDelegation.mockClear(); });
  it('hub delegation by default; choosing direct issuance preselects the first credential and lists every provider', async () => {
    const { onChange } = renderIt();
    expect(screen.getByTestId('issuance-selector')).toHaveTextContent('domains:issuance.notions');
    expect(screen.getByLabelText(/domains:issuance.hub.name/)).toBeChecked();
    await screen.findByText(/domains:issuance.hub.desc/);
    await waitFor(() => expect(api.getCredentials).toHaveBeenCalled());
    await userEvent.click(screen.getByTestId('issuance-direct'));
    expect(onChange).toHaveBeenCalledWith('ovh1');
  });
  it('direct: credential picker with provider labels, zone check calls the API with the credential and reports the result', async () => {
    const { onChange } = renderIt({ value: 'cf1' });
    const select = await screen.findByLabelText('domains:issuance.credential') as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(3));
    expect(screen.getByText('cf-main (Cloudflare)')).toBeInTheDocument();
    expect(screen.getByText('hub (OVH · ovh-eu)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /domains:issuance.verifyZone/ }));
    await waitFor(() => expect(api.checkDelegation).toHaveBeenCalledWith('app.cf.example', 'cf1'));
    expect(await screen.findByRole('status')).toHaveTextContent('domains:issuance.zoneOk:{"zone":"cf.example","provider":"CLOUDFLARE"}');
    await userEvent.selectOptions(select, 'ovh1');
    expect(onChange).toHaveBeenCalledWith('ovh1');
    await userEvent.click(screen.getByLabelText(/domains:issuance.hub.name/));
    expect(onChange).toHaveBeenCalledWith('');
  });
  it('zone absent from the account → warning', async () => {
    api.checkDelegation.mockResolvedValueOnce({ data: { name: 'x', mode: 'direct', provider: 'OVH', zone: null, inAccount: false, warning: 'No zone of this OVH account contains x' } });
    renderIt({ value: 'ovh1' });
    await screen.findByLabelText('domains:issuance.credential');
    await userEvent.click(await screen.findByRole('button', { name: /domains:issuance.verifyZone/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No zone of this OVH account contains x');
  });
  it('hidden for HTTP_PER_HOST and for internally-resolved (locked) domains', () => {
    const a = renderIt({ certMode: 'HTTP_PER_HOST' });
    expect(screen.getByTestId('issuance-hidden')).toHaveTextContent('domains:issuance.notForPerHost');
    a.unmount();
    renderIt({ locked: true });
    expect(screen.getByTestId('issuance-hidden')).toHaveTextContent('domains:issuance.lockedInternal');
    expect(screen.queryByTestId('issuance-selector')).toBeNull();
  });
});
