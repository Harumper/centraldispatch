// SPDX-License-Identifier: AGPL-3.0-or-later
/** The single display of a row's state: redundant → calm label naming the cover, the proof and the raw state in the tooltip; otherwise the real badge. */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CertStateCell } from './certBadges';
import { aCert } from './certTestData';

const bare = aCert({ id: 'bare', names: ['shop.example.net'], state: 'FAILING', lastError: 'DNS problem' });
const wild = aCert({ id: 'wild', names: ['*.example.net', 'example.net'] });

describe('CertStateCell', () => {
  it('redundant (exact): « redundant · covered by *.example.net », neutral; the tooltip says the proof and the raw state', () => {
    render(<CertStateCell cert={bare} redundant={{ covering: wild, proof: 'exact' }} />);
    const b = screen.getByTestId('cert-state-badge');
    expect(b).toHaveTextContent(/covered by \*\.example\.net/);
    expect(b).toHaveClass('badge-neutral');
    expect(b.dataset.redundant).toBe('exact');
    expect(b.title).toContain('DNS problem');
  });
  it('redundant (domainCheck): the tooltip never claims an exact match — it names the domain check', () => {
    render(<CertStateCell cert={bare} redundant={{ covering: wild, proof: 'domainCheck' }} />);
    const b = screen.getByTestId('cert-state-badge');
    expect(b.title).toMatch(/domain's check/i);
    expect(b.title).not.toMatch(/exact/i);
  });
  it('not redundant: the real « failing » badge, unchanged', () => {
    render(<CertStateCell cert={bare} />);
    const b = screen.getByTestId('cert-state-badge');
    expect(b.dataset.redundant).toBeUndefined();
    expect(b).not.toHaveClass('badge-neutral');
  });
});
