// SPDX-License-Identifier: AGPL-3.0-or-later
/** W2 single source: mode/level are NOT editable in the instance form — read-only + link in edition, defaults note at creation. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WafFormFields from './WafFormFields';
import { INITIAL_FORM_DATA } from './instanceFormTypes';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const enabled = { ...INITIAL_FORM_DATA, role: 'DISPATCHER' as const, wafEnabled: true, wafMode: 'DETECT' as const, wafLevel: 'HIGH' as const };

describe('WafFormFields', () => {
  it('creation: toggle only, no mode/level selects, defaults note', () => {
    render(<MemoryRouter><WafFormFields formData={enabled} setFormData={() => {}} /></MemoryRouter>);
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('form.wafCreateDefaults')).toBeInTheDocument();
  });

  it('edition: current mode/level read-only and a link to the WAF page', () => {
    render(<MemoryRouter><WafFormFields formData={enabled} setFormData={() => {}} instanceId="i1" /></MemoryRouter>);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('form.wafModeDetect')).toBeInTheDocument();
    expect(screen.getByText('form.wafLevelHigh')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /form.wafEditOnPage/ })).toHaveAttribute('href', '/waf/i1');
    expect(screen.getByText(/form.wafEditHint/)).toBeInTheDocument();
  });
});
