// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings socle lot 4 — Settings › Certificates is an explicit entry: « managed in TLS / SSL », a link per TLS view, the DNS credentials kept here. */
import '../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CertificatesPointer from './CertificatesPointer';

vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, delegation: false }) }));

describe('CertificatesPointer', () => {
  it('says where certificates are managed and links there — the whole TLS settings and each of its views (Consumers only with its Pro module)', () => {
    render(<MemoryRouter><CertificatesPointer /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Managed in TLS / SSL');
    expect(screen.getByTestId('certificates-pointer-open')).toHaveAttribute('href', '/certificates?view=settings');
    expect(screen.getByTestId('certificates-pointer-master-tls')).toHaveAttribute('href', '/certificates?view=settings&sub=master-tls');
    expect(screen.queryByTestId('certificates-pointer-consumers')).toBeNull();
    expect(screen.getByRole('link', { name: 'DNS credentials' })).toHaveAttribute('href', '/settings/certificates/dns-credentials');
  });
});
