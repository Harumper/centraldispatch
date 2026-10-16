// SPDX-License-Identifier: AGPL-3.0-or-later
/** Brique 4-bis — the domain view only CONSULTS its WAF (on/off, mode, level, N exclusions) and links to the WAF page, on its row. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import DomainWafTab from './DomainWafTab';
import type { Domain } from '../../types';

const api = vi.hoisted(() => ({ getWaf: vi.fn(), setWaf: vi.fn() }));
vi.mock('../../services/api', () => ({ domainApi: { getWaf: api.getWaf, setWaf: api.setWaf } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.count !== undefined ? `${k}:${o.count}` : k) }) }));

const domain = { id: 'd1', name: 'shop.example.test', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' } as unknown as Domain;
const dispatcher = { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm', wafContainerName: 'waf-edge' };
const renderTab = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DomainWafTab domain={domain} /></MemoryRouter></QueryClientProvider>);

describe('DomainWafTab (read only)', () => {
  it('on: one-line summary (on, mode, level, N exclusions), no control, the button opens the WAF page on this domain', async () => {
    api.getWaf.mockResolvedValue({ data: { wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'MEDIUM', wafExclusions: [{ path: '/api', ruleIds: ['942100'] }, { path: '/x', ruleIds: ['1'] }], traefik: dispatcher } });
    renderTab();
    const summary = await screen.findByTestId('domain-waf-summary');
    for (const txt of ['domains:waf.on', 'containers:form.wafModeBlock', 'containers:form.wafLevelMedium', 'waf:domains.exclusions:2']) expect(summary).toHaveTextContent(txt);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/942100/)).toBeNull(); // no exclusions editor
    expect(screen.getByTestId('domain-waf-manage')).toHaveAttribute('href', '/waf/disp?tab=domains&domain=d1');
    expect(api.setWaf).not.toHaveBeenCalled();
  });

  it('off: said off; delegated (exclusions redacted): no count; not behind an internal Dispatcher: the reason, no button', async () => {
    api.getWaf.mockResolvedValue({ data: { wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', traefik: dispatcher } });
    const { unmount } = renderTab();
    expect(await screen.findByTestId('domain-waf-summary')).toHaveTextContent('waf:domains.off');
    unmount();
    api.getWaf.mockResolvedValue({ data: { wafEnabled: true, wafMode: 'DETECT', wafLevel: 'LOW', traefik: dispatcher } });
    const second = renderTab();
    expect(await screen.findByTestId('domain-waf-summary')).not.toHaveTextContent('waf:domains.exclusions');
    second.unmount();
    api.getWaf.mockResolvedValue({ data: { wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [], traefik: { ...dispatcher, role: 'MASTER', parentId: null } } });
    renderTab();
    expect(await screen.findByTestId('domain-waf-ineligible')).toBeInTheDocument();
    expect(screen.queryByTestId('domain-waf-manage')).toBeNull();
  });
});
