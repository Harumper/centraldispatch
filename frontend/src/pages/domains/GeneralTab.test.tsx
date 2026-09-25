/** Lot 1 ACME: the domain form no longer shows the misleading DNS/sync controls. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import GeneralTab from './GeneralTab';
import { DOMAIN_FORM_INITIAL } from './domainFormDefaults';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));

describe('GeneralTab (domain form)', () => {
  it('provider offers OVH / MANUAL / LOCAL only; no autoSync, no credential select, no DNS-01 hint', () => {
    render(<GeneralTab formData={{ ...DOMAIN_FORM_INITIAL, provider: 'OVH' }} setFormData={() => {}} editingDomain={null}
      instances={[]} onSubmit={(e) => e.preventDefault()} onCancel={() => {}} />);
    // Labels are not associated to controls in this form: take the select whose options hold the providers.
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    const provider = selects.find(s => Array.from(s.options).some(o => o.value === 'MANUAL'))!;
    expect(Array.from(provider.options).map(o => o.value)).toEqual(['OVH', 'MANUAL', 'LOCAL']);
    expect(screen.queryByRole('checkbox', { name: /Auto-sync/ })).toBeNull();
    expect(screen.queryByText(/OVH Credential/)).toBeNull();
    expect(screen.queryByText(/DNS-01/)).toBeNull();
    expect('autoSync' in DOMAIN_FORM_INITIAL).toBe(false);
    expect('ovhCredentialId' in DOMAIN_FORM_INITIAL).toBe(false);
  });
});
