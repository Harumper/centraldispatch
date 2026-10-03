// SPDX-License-Identifier: AGPL-3.0-or-later
/** T4 — ONE onboarding block on the dashboard: the checklist with the tour button inside; never two stacked cards. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OnboardingPanel from './OnboardingPanel';
import { useTourStore } from './tourStore';

const api = vi.hoisted(() => ({ instances: [] as unknown[], domains: [] as unknown[], services: [] as unknown[], hideChecklist: vi.fn(async () => ({ success: true })), markOnboardingDone: vi.fn(async () => ({ success: true })) }));
vi.mock('../services/api', () => ({
  traefikApi: { getInstances: async () => ({ data: api.instances }) },
  domainApi: { getDomains: async () => ({ data: api.domains }) },
  serviceApi: { getServices: async () => ({ data: api.services }) },
  usersApi: { hideChecklist: api.hideChecklist, markOnboardingDone: api.markOnboardingDone },
}));
const auth = vi.hoisted(() => ({ user: null as null | { role: string; onboardingDone?: boolean; checklistHidden?: boolean }, checkAuth: vi.fn(async () => {}) }));
vi.mock('../stores/authStore', () => ({ useAuthStore: () => auth }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const renderPanel = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><OnboardingPanel /></MemoryRouter></QueryClientProvider>);
beforeEach(() => {
  vi.clearAllMocks(); api.instances = []; api.domains = []; api.services = [];
  auth.user = { role: 'ADMIN', onboardingDone: false, checklistHidden: false };
  useTourStore.setState({ active: false, acknowledged: [], skippedThisSession: false });
});

describe('OnboardingPanel', () => {
  it('fresh install: one block — checklist 1/5 with the tour button INSIDE, no separate tour card', async () => {
    renderPanel();
    expect(await screen.findByTestId('checklist-progress')).toHaveTextContent('1/5');
    expect(screen.getByTestId('panel-tour')).toBeInTheDocument();
    expect(screen.queryByTestId('tour-offer')).not.toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(1);
    expect(screen.getByTestId('checklist-admin')).toHaveAttribute('data-done', 'true');
    expect(screen.getByRole('link', { name: 'tour:checklist.items.domain' })).toHaveAttribute('href', '/domains/new');
    await userEvent.click(screen.getByTestId('panel-tour'));
    expect(useTourStore.getState().active).toBe(true);
  });
  it('items tick from reality; the tour button disappears once a domain exists (offer rule), checklist remains', async () => {
    api.instances = [{ id: 'm1', role: 'MASTER', status: 'RUNNING' }]; api.domains = [{ id: 'd1' }];
    renderPanel();
    expect(await screen.findByTestId('checklist-progress')).toHaveTextContent('4/5');
    expect(screen.getByTestId('checklist-domain')).toHaveAttribute('data-done', 'true');
    expect(screen.getByTestId('checklist-service')).toHaveAttribute('data-done', 'false');
    expect(screen.queryByTestId('panel-tour')).not.toBeInTheDocument();
  });
  it('everything done (existing install) → no block at all', async () => {
    api.instances = [{ id: 'm1', role: 'MASTER', status: 'RUNNING' }]; api.domains = [{}]; api.services = [{}];
    renderPanel();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('onboarding-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tour-offer')).not.toBeInTheDocument();
  });
  it('"Hide" records the separate flag (the tour is NOT marked done)', async () => {
    renderPanel();
    await userEvent.click(await screen.findByText('tour:checklist.hide'));
    await waitFor(() => expect(api.hideChecklist).toHaveBeenCalledTimes(1));
    expect(api.markOnboardingDone).not.toHaveBeenCalled();
    expect(auth.checkAuth).toHaveBeenCalled();
  });
  it('checklist hidden but the tour still offerable → the plain tour offer alone (still one block)', async () => {
    auth.user = { role: 'ADMIN', onboardingDone: false, checklistHidden: true };
    renderPanel();
    expect(await screen.findByTestId('tour-offer')).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-panel')).not.toBeInTheDocument();
  });
  it('read-only user → nothing; collapsing keeps the progress visible', async () => {
    auth.user = { role: 'VIEWER' };
    const a = renderPanel();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('onboarding-panel')).not.toBeInTheDocument();
    a.unmount();
    auth.user = { role: 'ADMIN', onboardingDone: true, checklistHidden: false };
    renderPanel();
    const toggle = (await screen.findByTestId('checklist-progress')).closest('button')!;
    await userEvent.click(toggle);
    expect(screen.queryByTestId('checklist-domain')).not.toBeInTheDocument();
    expect(screen.getByTestId('checklist-progress')).toHaveTextContent('1/5');
  });
});
