// SPDX-License-Identifier: AGPL-3.0-or-later
/** T1 — every tour step's anchor exists on the real element (stable data-tour attribute, never a CSS selector). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DataViewHeader from '../components/DataView/DataViewHeader';
import { TOUR_STEPS } from './tourSteps';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
// Component sources as raw text (Vite), keyed '../pages/Dashboard.tsx' etc.
const SOURCES = import.meta.glob(['../pages/**/*.tsx', '../components/**/*.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const src = (p: string) => { const s = SOURCES[`../${p}`]; if (s === undefined) throw new Error(`source not found: ${p}`); return s; };

const WHERE: Record<string, { file: string; marker: string }> = {
  dashboard: { file: 'pages/Dashboard.tsx', marker: 'data-tour="dashboard"' },
  'nav-domains': { file: 'components/Layout.tsx', marker: 'data-tour={`nav-${item.key}`}' },
  'nav-services': { file: 'components/Layout.tsx', marker: 'data-tour={`nav-${item.key}`}' },
  'nav-canvas': { file: 'components/Layout.tsx', marker: 'data-tour={`nav-${item.key}`}' },
  'domains-add': { file: 'pages/Domains.tsx', marker: "tourId: 'domains-add'" },
  'services-add': { file: 'pages/Services.tsx', marker: "tourId: 'services-add'" },
  'domain-name': { file: 'pages/domains/wizard/StepDomain.tsx', marker: 'data-tour="domain-name"' },
  'domain-instance': { file: 'pages/domains/wizard/StepDomain.tsx', marker: 'data-tour="domain-instance"' },
  'service-name': { file: 'components/serviceWizard/StepServiceInfo.tsx', marker: 'data-tour="service-name"' },
  'service-backend': { file: 'components/serviceWizard/StepServiceInfo.tsx', marker: 'data-tour="service-backend"' },
  canvas: { file: 'pages/Canvas.tsx', marker: 'data-tour="canvas"' },
};

describe('tour anchors', () => {
  it('every step has its anchor placed in the real component source', () => {
    for (const s of TOUR_STEPS) {
      const w = WHERE[s.anchor];
      expect(w, `no placement known for ${s.anchor}`).toBeTruthy();
      expect(src(w.file)).toContain(w.marker);
    }
    // nav keys used by the nav-* anchors exist in the navigation list
    const layout = src('components/Layout.tsx');
    for (const key of ['domains', 'services', 'canvas']) expect(layout).toContain(`key: '${key}'`);
  });
  it('DataView add button renders the data-tour attribute from tourId', () => {
    render(<MemoryRouter><DataViewHeader title="Domains" icon={() => null} addButton={{ label: 'Add', to: '/domains/new', tourId: 'domains-add' }} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Add' })).toHaveAttribute('data-tour', 'domains-add');
  });
});
