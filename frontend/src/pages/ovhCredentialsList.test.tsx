// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot IA-4b (C4) — the DNS credentials list is a sub-view of its own (emission AND DynHost): no « back to Emission » link. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../i18n';

vi.mock('../services/api', () => ({ ovhApi: { getCredentials: async () => ({ data: [] }) } }));
const { default: OvhCredentials } = await import('./OvhCredentials');

describe('DNS credentials list', () => {
  it('no parent link to Emission; the settings label says emission AND DynHost', async () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><OvhCredentials /></MemoryRouter></QueryClientProvider>);
    await screen.findAllByRole('heading');
    expect(screen.queryByTestId('dns-credentials-parent')).toBeNull();
    expect(screen.queryAllByRole('link').map((a) => a.getAttribute('href'))).not.toContain('/settings/certificates/emission');
    expect(i18n.t('settings:subsections.certificates.dnsCredentials', { lng: 'fr' })).toBe('Identifiants DNS (émission et DynHost)');
  });

  it('lot IA-finition — the search field speaks French (no English fallback)', async () => {
    await i18n.changeLanguage('fr');
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><OvhCredentials /></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByPlaceholderText('Rechercher un identifiant…')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Search credentials/)).toBeNull();
  });
});
