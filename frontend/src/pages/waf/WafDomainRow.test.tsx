// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — the WAF is edited PER DOMAIN FROM THE WAF PAGE: each control of a row calls the brique 4 route
 * PUT /domains/:id/waf for THAT domain only; the guards disable with the reason; a delegated client (exclusions
 * redacted by scopeRedact) gets no guessed count.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import WafDomainsList from './WafDomainsList';

const api = vi.hoisted(() => ({
  domains: [] as unknown[],
  getWaf: vi.fn(async () => ({ data: { wafExclusions: [{ path: '/api', ruleIds: ['942100'] }] } })),
  setWaf: vi.fn(async () => ({ data: { ok: true } })),
  presets: vi.fn(async () => ({ data: [{ id: 'p1', name: 'OAuth', description: 'x', exclusion: { path: '/oauth/', ruleIds: ['930120'] } }] })),
}));
vi.mock('../../services/api', () => ({
  domainApi: { getDomains: async () => ({ data: api.domains }), getWaf: api.getWaf, setWaf: api.setWaf },
  traefikApi: { getWafExclusionPresets: api.presets },
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.detail ? `${k}:${o.detail}` : o?.domains ? `${k}:${o.domains}` : o?.count !== undefined ? `${k}:${o.count}` : k) }) }));

const SHOP = { id: 'd1', name: 'shop.example.test', traefikId: 'i1', wafEnabled: true, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [{ path: '/api', ruleIds: ['942100'] }], tlsTermination: 'MASTER' };
const BLOG = { id: 'd2', name: 'blog.example.test', traefikId: 'i1', wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [], tlsTermination: 'MASTER' };
const renderList = (eligible = true, entry = '/waf/i1') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[entry]}><WafDomainsList instanceId="i1" eligible={eligible} /></MemoryRouter>
  </QueryClientProvider>);
const row = async (name: string) => (await screen.findAllByTestId('waf-domain-row')).find((r) => r.textContent?.includes(name))!;

describe('WAF page — per-domain editing', () => {
  beforeEach(() => { vi.clearAllMocks(); api.domains = [SHOP, BLOG]; });

  it('mode / level of ONE domain saved through its own route; the other domain untouched', async () => {
    renderList();
    const shop = within(await row('shop'));
    fireEvent.change(shop.getByTestId('waf-domain-mode'), { target: { value: 'BLOCK' } });
    for (const l of ['MEDIUM', 'HIGH', 'MEDIUM']) fireEvent.change(shop.getByTestId('waf-domain-level'), { target: { value: l } }); // choices only select
    expect(api.setWaf).not.toHaveBeenCalled();
    fireEvent.click(shop.getByTestId('waf-domain-save'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledTimes(1)); // ONE save → one PUT → one hot reload
    expect(api.setWaf).toHaveBeenCalledWith('d1', { wafMode: 'BLOCK', wafLevel: 'MEDIUM' });
  });

  it('the toggle switches THIS domain on; a server refusal is said, naming the domains', async () => {
    api.setWaf.mockRejectedValueOnce({ response: { data: { code: 'WAF_TERMINATION_CONFLICT', domains: ['other.example.test'] } } });
    renderList();
    const blog = within(await row('blog'));
    fireEvent.click(blog.getByTestId('waf-domain-toggle'));
    fireEvent.change(blog.getByTestId('waf-domain-level'), { target: { value: 'HIGH' } }); // on + level in the SAME save
    expect(api.setWaf).not.toHaveBeenCalled();
    fireEvent.click(blog.getByTestId('waf-domain-save'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledWith('d2', { wafEnabled: true, wafLevel: 'HIGH' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('domains:waf.errors.WAF_TERMINATION_CONFLICT:other.example.test', expect.anything()));
  });

  it('lot D — exclusions OPEN by default, no collapse: each WAF domain shows its editor (its own list), the column says the count', async () => {
    renderList();
    const shop = within(await row('shop'));
    expect(shop.getByTestId('waf-domain-exclusions-count')).toHaveTextContent('waf:domains.exclusions:1');
    expect(shop.queryByTestId('waf-domain-exclusions-toggle')).toBeNull();
    expect(shop.getByTestId('waf-domain-exclusions')).toBeVisible();
    expect(await shop.findByText(/942100/)).toBeInTheDocument();
    await waitFor(() => expect(api.getWaf).toHaveBeenCalledWith('d1'));
    expect(api.getWaf).not.toHaveBeenCalledWith('d2');
  });

  it('guards: not an internal Dispatcher → every toggle disabled with the reason; TLS ended at the Dispatcher → that row disabled with the reason', async () => {
    const { unmount } = renderList(false);
    expect(await screen.findByTestId('waf-domains-ineligible')).toBeInTheDocument();
    for (const t of screen.getAllByTestId('waf-domain-toggle')) expect(t).toBeDisabled();
    unmount();
    api.domains = [SHOP, { ...BLOG, tlsTerminationActive: 'DISPATCHER' }];
    renderList();
    const blog = within(await row('blog'));
    expect(blog.getByTestId('waf-domain-toggle')).toBeDisabled();
    expect(blog.getByTestId('waf-domain-terminates')).toBeInTheDocument();
    expect(within(await row('shop')).getByTestId('waf-domain-toggle')).not.toBeDisabled();
  });

  it('delegation: exclusions redacted from the list → no count shown (never a guessed « 0 »)', async () => {
    api.domains = [{ ...SHOP, wafExclusions: undefined }];
    renderList();
    const cell = within(await row('shop')).getByTestId('waf-domain-exclusions-count');
    // the label until the domain's own list answers, then ITS count — never a guessed « 0 »
    await waitFor(() => expect(cell).toHaveTextContent(/^waf:domains\.exclusions(Label|:[1-9]\d*)$/));
  });

  it('brique 4-ter: a legacy container recreated once for hot reload → said; a candidate refused by the pre-test → said with nginx\'s reason', async () => {
    api.setWaf.mockResolvedValueOnce({ data: { ok: true, reconcile: { action: 'recreated-for-hot-reload' } } } as never);
    renderList();
    const shop = within(await row('shop'));
    fireEvent.change(shop.getByTestId('waf-domain-mode'), { target: { value: 'BLOCK' } });
    fireEvent.click(shop.getByTestId('waf-domain-save'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('domains:waf.recreatedForHotReload', expect.anything()));
    api.setWaf.mockRejectedValueOnce({ response: { data: { code: 'WAF_CONFIG_INVALID', error: 'nginx: [emerg] Rules error' } } });
    fireEvent.change(shop.getByTestId('waf-domain-level'), { target: { value: 'HIGH' } });
    fireEvent.click(shop.getByTestId('waf-domain-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('domains:waf.errors.WAF_CONFIG_INVALID:nginx: [emerg] Rules error', expect.anything()));
  });

  it('polish: the SAME widgets as the overview (amber switch, dropdowns — no segmented buttons, no « WAF off » checkbox), in a column table; one compact note', async () => {
    renderList();
    const header = await screen.findByTestId('waf-domains-header');
    expect([...header.children].map((c) => c.textContent)).toEqual(['domain', 'waf', 'mode', 'level', 'exclusions', 'actions'].map((c) => `waf:overview.columns.${c}`));
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    const shop = within(await row('shop'));
    expect(shop.getByTestId('waf-domain-toggle')).toHaveAttribute('role', 'switch');
    expect(shop.getByTestId('waf-domain-switch').className).toContain('peer-checked:bg-warning-solid');
    expect((shop.getByTestId('waf-domain-mode') as HTMLElement).tagName).toBe('SELECT');
    expect((shop.getByTestId('waf-domain-level') as HTMLElement).tagName).toBe('SELECT');
    expect(within(await row('blog')).queryByText('waf:domains.off')).toBeNull();
    const help = screen.getByTestId('waf-domains-help');
    expect(help).toHaveTextContent('waf:domains.help');
    expect(help.querySelector('details')).not.toHaveAttribute('open'); // the how-to folded, not three paragraphs
    expect(within(help).getByText('waf:domains.learnMore')).toBeInTheDocument();
  });

  it('lot D — every WAF domain open at once: the presets are fetched ONCE for the page (shared cache), not once per panel', async () => {
    api.domains = [SHOP, { ...SHOP, id: 'd3', name: 'api.example.test' }, { ...SHOP, id: 'd4', name: 'docs.example.test' }];
    renderList();
    expect(await screen.findAllByTestId('waf-domain-exclusions')).toHaveLength(3);
    await waitFor(() => expect(screen.getAllByText('OAuth').length).toBe(3)); // each panel shows them
    expect(api.presets).toHaveBeenCalledTimes(1);
  });
});

