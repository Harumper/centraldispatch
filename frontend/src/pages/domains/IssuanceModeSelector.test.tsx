// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Masquage « Émission directe » (lot A) — the issuance of a DNS_WILDCARD domain is SAID, no longer chosen: hub delegation,
 * no radio, no credential picker, no zone check (no API call). A domain that still carries its own credential is said
 * « direct issuance », read only — never shown as hub. Hidden for HTTP_PER_HOST and internally-resolved domains.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import IssuanceModeSelector from './IssuanceModeSelector';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const renderIt = (props: Partial<Parameters<typeof IssuanceModeSelector>[0]> = {}) => render(<IssuanceModeSelector certMode="DNS_WILDCARD" value="" {...props} />);

describe('IssuanceModeSelector — said, not chosen', () => {
  it('hub delegation stated; no choice offered at all (no radio, no select, no button)', () => {
    renderIt();
    const box = screen.getByTestId('issuance-selector');
    expect(box).toHaveAttribute('data-mode', 'hub');
    expect(box).toHaveTextContent('domains:issuance.hub.name');
    expect(box).toHaveTextContent('domains:issuance.hub.desc');
    for (const role of ['radio', 'combobox', 'button', 'checkbox']) expect(screen.queryAllByRole(role)).toHaveLength(0);
    expect(screen.queryByTestId('issuance-direct')).toBeNull();
  });
  it('a domain still on its own credential is said « direct issuance », read only — never shown as hub', () => {
    renderIt({ value: 'cf1' });
    const box = screen.getByTestId('issuance-selector');
    expect(box).toHaveAttribute('data-mode', 'direct');
    expect(box).toHaveTextContent('domains:issuance.direct.name');
    expect(box).not.toHaveTextContent('domains:issuance.hub.name');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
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
