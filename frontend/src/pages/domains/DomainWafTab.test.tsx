// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 4 — the WAF of a domain: on/off, mode, level, its own exclusions; the guards said, never silently ignored. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import DomainWafTab from './DomainWafTab';
import type { Domain } from '../../types';

const api = vi.hoisted(() => ({ getWaf: vi.fn(), setWaf: vi.fn(async () => ({ data: { ok: true } })), presets: vi.fn(async () => ({ data: [] })) }));
vi.mock('../../services/api', () => ({ domainApi: { getWaf: api.getWaf, setWaf: api.setWaf }, traefikApi: { getWafExclusionPresets: api.presets } }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, string>) => (o?.domains ? `${k}:${o.domains}` : k) }) }));

const domain = { id: 'd1', name: 'shop.example.test', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' } as unknown as Domain;
const dispatcher = { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm', wafContainerName: null };
const renderTab = (d = domain) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DomainWafTab domain={d} /></MemoryRouter></QueryClientProvider>);

describe('DomainWafTab', () => {
  beforeEach(() => { api.setWaf.mockClear(); toast.error.mockClear(); });

  it('off: scope « this domain », the new-WAF defaults (detection, PL1) said; the toggle turns it on for THIS domain', async () => {
    api.getWaf.mockResolvedValue({ data: { wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [], traefik: dispatcher } });
    renderTab();
    expect(await screen.findByText('domains:waf.scope')).toBeInTheDocument();
    expect(screen.getByText('domains:waf.newDefaults')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('domain-waf-toggle'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledWith('d1', { wafEnabled: true }));
  });

  it('on: mode / level saved for this domain; its exclusions editor is there; the container page linked', async () => {
    api.getWaf.mockResolvedValue({ data: { wafEnabled: true, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [{ path: '/api', ruleIds: ['942100'] }], traefik: { ...dispatcher, wafContainerName: 'waf-edge' } } });
    renderTab();
    fireEvent.change(await screen.findByTestId('domain-waf-mode'), { target: { value: 'BLOCK' } });
    fireEvent.change(screen.getByTestId('domain-waf-level'), { target: { value: 'MEDIUM' } });
    fireEvent.click(screen.getByTestId('domain-waf-save'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledWith('d1', { wafMode: 'BLOCK', wafLevel: 'MEDIUM' }));
    expect(screen.getByRole('link', { name: /domains:waf.containerPage/ })).toHaveAttribute('href', '/waf/disp');
    expect(await screen.findByText(/942100/)).toBeInTheDocument();
  });

  it('guards: not behind an internal Dispatcher → disabled with the reason; ending TLS at the Dispatcher → disabled with the reason', async () => {
    api.getWaf.mockResolvedValue({ data: { wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [], traefik: { ...dispatcher, role: 'MASTER', parentId: null } } });
    const { unmount } = renderTab();
    expect(await screen.findByTestId('domain-waf-ineligible')).toBeInTheDocument();
    expect(screen.getByTestId('domain-waf-toggle')).toBeDisabled();
    unmount();
    api.getWaf.mockResolvedValue({ data: { wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [], traefik: dispatcher } });
    renderTab({ ...domain, tlsTerminationActive: 'DISPATCHER' } as Domain);
    expect(await screen.findByTestId('domain-waf-terminates')).toBeInTheDocument();
    expect(screen.getByTestId('domain-waf-toggle')).toBeDisabled();
  });

  it('a refusal from the server is translated, naming the domains (lot 2 guard)', async () => {
    api.getWaf.mockResolvedValue({ data: { wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [], traefik: dispatcher } });
    api.setWaf.mockRejectedValueOnce({ response: { data: { code: 'WAF_TERMINATION_CONFLICT', domains: ['other.example.test'] } } });
    renderTab();
    fireEvent.click(await screen.findByTestId('domain-waf-toggle'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('domains:waf.errors.WAF_TERMINATION_CONFLICT:other.example.test', expect.anything()));
  });
});
