// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot IA-4a (B6) — the Emission recap shows where the Master's certificates come from, linked to its sub-view. */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import AcmeSummaryCard from './AcmeSummaryCard';

const status = { configured: true, dns01Configured: true, email: 'a@b.c', credentialName: 'hub', credentialEndpoint: 'ovh-eu', acmeDelegationZone: 'hub.example.net', certModes: { DNS_WILDCARD: 2, HTTP_PER_HOST: 1 } } as never;

describe('AcmeSummaryCard', () => {
  it.each([['TRAEFIK_ACME', "Traefik (the Master's ACME)"], ['CD_FILES', 'CentralDispatch (files)']])('%s: the Master TLS source shown, linked to its sub-view', async (source, label) => {
    await i18n.changeLanguage('en');
    render(<MemoryRouter><AcmeSummaryCard status={status} masterTlsSource={source} /></MemoryRouter>);
    expect(screen.getByTestId('acme-summary')).toHaveTextContent(label);
    expect(screen.getByTestId('acme-master-source-link')).toHaveAttribute('href', '/settings/certificates/master-tls');
  });
});
