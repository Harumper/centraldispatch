// SPDX-License-Identifier: AGPL-3.0-or-later
/** Dashboard quick actions: six cards (+ service, backend, settings), each to an existing route, all with the same card. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import QuickActionsCard from './QuickActionsCard';
import { SETTINGS_ROUTES } from '../../settingsRoutes';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const APP = import.meta.glob('/src/App.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('QuickActionsCard', () => {
  it('six cards in order, each a link to its destination, with its title and subtitle', () => {
    render(<MemoryRouter><QuickActionsCard /></MemoryRouter>);
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/canvas', '/containers', '/domains', '/services/new', '/backends/new', '/settings']);
    for (const k of ['addService', 'addBackend', 'settings']) {
      expect(screen.getByText(`dashboard:quickActions.${k}`)).toBeInTheDocument();
      expect(screen.getByText(`dashboard:quickActions.${k}Desc`)).toBeInTheDocument();
    }
    expect(new Set(links.map((l) => l.className)).size).toBe(1); // the same card for all six
  });

  it('the new destinations are real routes (service and backend creation pages, the settings)', () => {
    expect(APP['/src/App.tsx']).toContain('path="services/new"');
    expect(APP['/src/App.tsx']).toContain('path="backends/new"');
    expect(SETTINGS_ROUTES.map((r) => r.path)).toContain('settings');
  });
});
