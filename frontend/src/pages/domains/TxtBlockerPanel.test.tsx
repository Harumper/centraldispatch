// SPDX-License-Identifier: AGPL-3.0-or-later
/** Split-DNS S1: copyable TXT fields, then Verify shows TXT / authoritative / public results separately, with a leak hint. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TxtBlockerPanel, { BLOCKER_TXT_VALUE } from './TxtBlockerPanel';

const api = vi.hoisted(() => ({ checkBlocker: vi.fn() }));
vi.mock('../../services/api', () => ({ domainApi: { checkBlocker: api.checkBlocker } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const OK = { name: 'lab.example.net', label: 'lab', parentZone: 'example.net', expectedTxt: BLOCKER_TXT_VALUE, txtPresent: true, txtValue: BLOCKER_TXT_VALUE, probeName: 'probe-x.lab.example.net', cascadeAuthoritative: 'nxdomain', cascadePublic: [{ resolver: '1.1.1.1', result: 'nxdomain' }, { resolver: '8.8.8.8', result: 'nxdomain' }], nameservers: ['dns1.ovh'], ok: true, warning: null };
const LEAK = { ...OK, txtPresent: false, txtValue: null, cascadePublic: [{ resolver: '1.1.1.1', result: 'leaks' }, { resolver: '8.8.8.8', result: 'nxdomain' }], ok: false };
const renderIt = () => render(<QueryClientProvider client={new QueryClient()}><TxtBlockerPanel domainName="lab.example.net" /></QueryClientProvider>);

describe('TxtBlockerPanel', () => {
  beforeEach(() => api.checkBlocker.mockReset());

  it('shows the three copyable fields derived from the name (label lab, TXT, doc value)', () => {
    renderIt();
    expect(screen.getByText('lab')).toBeInTheDocument();
    expect(screen.getByText('TXT')).toBeInTheDocument();
    expect(screen.getByText(BLOCKER_TXT_VALUE)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /domains:blocker.copy/ })).toHaveLength(3);
    expect(screen.getByText(/domains:blocker.intro:.*"zone":"example.net".*"label":"lab"/)).toBeInTheDocument();
    expect(screen.queryByTestId('txt-blocker-result')).toBeNull();
  });

  it('Verify → all green: TXT present, authoritative + both public resolvers NXDOMAIN, status line', async () => {
    api.checkBlocker.mockResolvedValue({ data: OK });
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: /domains:blocker.verify$/ }));
    await waitFor(() => expect(api.checkBlocker).toHaveBeenCalledWith('lab.example.net'));
    const res = await screen.findByTestId('txt-blocker-result');
    expect(res).toHaveTextContent('domains:blocker.txtPresent');
    expect(res).toHaveTextContent('domains:blocker.authoritative');
    expect(res).toHaveTextContent('domains:blocker.public:{"resolver":"1.1.1.1"}');
    expect(res).toHaveTextContent('domains:blocker.public:{"resolver":"8.8.8.8"}');
    expect(res.querySelectorAll('li').length).toBe(3);
    expect(screen.getByRole('status')).toHaveTextContent('domains:blocker.allGood');
  });

  it('Verify → TXT missing and 1.1.1.1 leaking: per-resolver outcome and the leak hint', async () => {
    api.checkBlocker.mockResolvedValue({ data: LEAK });
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: /domains:blocker.verify$/ }));
    const res = await screen.findByTestId('txt-blocker-result');
    expect(res).toHaveTextContent('domains:blocker.txtMissing');
    const items = Array.from(res.querySelectorAll('li')).map(li => li.textContent);
    expect(items[1]).toContain('1.1.1.1'); expect(items[1]).toContain('domains:blocker.leaks');
    expect(items[2]).toContain('8.8.8.8'); expect(items[2]).toContain('domains:blocker.nxdomain');
    expect(screen.getByRole('alert')).toHaveTextContent('domains:blocker.leakHint');
  });
});
