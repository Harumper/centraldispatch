/** Lot 1 ACME: the domain form no longer shows the misleading DNS/sync controls. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import GeneralTab from './GeneralTab';
import { DOMAIN_FORM_INITIAL } from './domainFormDefaults';
import type { Domain } from '../../types/models';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));

describe('GeneralTab (domain form)', () => {
  it('provider offers OVH / MANUAL only (LOCAL is backend-forced, S6); no autoSync, no credential select, no DNS-01 hint', () => {
    render(<GeneralTab formData={{ ...DOMAIN_FORM_INITIAL, provider: 'OVH' }} setFormData={() => {}} editingDomain={null}
      instances={[]} onSubmit={(e) => e.preventDefault()} onCancel={() => {}} />);
    // Labels are not associated to controls in this form: take the select whose options hold the providers.
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    const provider = selects.find(s => Array.from(s.options).some(o => o.value === 'MANUAL'))!;
    expect(Array.from(provider.options).map(o => o.value)).toEqual(['OVH', 'MANUAL']);
    expect(screen.queryByRole('checkbox', { name: /Auto-sync/ })).toBeNull();
    expect(screen.queryByText(/OVH Credential/)).toBeNull();
    expect(screen.queryByText(/DNS-01/)).toBeNull();
    expect('autoSync' in DOMAIN_FORM_INITIAL).toBe(false);
    expect('ovhCredentialId' in DOMAIN_FORM_INITIAL).toBe(false);
  });

  // Split-DNS S3: the lan-only opt-out only makes sense for a domain resolved by the internal DNS.
  const base = { id: 'd1', name: 'lab.example.fr', provider: 'OVH', certificateType: 'LETSENCRYPT', forceHttps: true, wwwRedirect: 'NONE', wildcardSans: [] } as unknown as Domain;
  const renderEdit = (domain: Domain | null, disableLanOnly = false) => render(
    <GeneralTab formData={{ ...DOMAIN_FORM_INITIAL, name: 'lab.example.fr', disableLanOnly }} setFormData={() => {}} editingDomain={domain}
      instances={[]} onSubmit={(e) => e.preventDefault()} onCancel={() => {}} />
  );

  it('lan-only opt-out hidden on creation and on a domain without a local zone', () => {
    renderEdit(null);
    expect(screen.queryByRole('checkbox', { name: /domains:general.disableLanOnly/ })).toBeNull();
    renderEdit({ ...base, localZone: false });
    expect(screen.queryByRole('checkbox', { name: /domains:general.disableLanOnly/ })).toBeNull();
  });

  it('lan-only opt-out shown (with hint) for a localZone domain and reflects the form value', () => {
    renderEdit({ ...base, localZone: true }, true);
    const box = screen.getByRole('checkbox', { name: /domains:general.disableLanOnly/ });
    expect(box).toBeChecked();
    expect(screen.getByText('domains:general.disableLanOnlyHint')).toBeInTheDocument();
    expect(DOMAIN_FORM_INITIAL.disableLanOnly).toBe(false);
  });
});
