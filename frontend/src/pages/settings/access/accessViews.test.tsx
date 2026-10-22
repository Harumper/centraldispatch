// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings socle lot 3 — Access in short views: sign-in methods and roles READ ONLY, emergency access with ITS save (same payload). */
import '../../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AccessMethodsSection from './AccessMethodsSection';
import RolesSection from './RolesSection';
import MaintenanceGroupSection from '../MaintenanceGroupSection';

const api = vi.hoisted(() => ({
  providers: vi.fn(async () => ({ local: true, keycloak: false, keycloakUnavailable: true })),
  getRoles: vi.fn(async () => ({ roles: ['ADMIN', 'OPERATOR', 'VIEWER'], roleInfo: {} })),
  getSettings: vi.fn(async () => ({ data: { emergencyAccessDurationMs: 240 * 60_000, globalHealthCheckIntervalSec: 60 } })),
  updateSettings: vi.fn(async (d: Record<string, unknown>) => ({ data: d })),
}));
vi.mock('../../../services/api', () => ({ authApi: { providers: api.providers }, usersApi: { getRoles: api.getRoles }, settingsApi: { getSettings: api.getSettings, updateSettings: api.updateSettings } }));
vi.mock('../../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, delegation: true }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

describe('Access views', () => {
  it('sign-in methods: local and Keycloak states READ from /auth/providers, their .env source, the Users link and the Pro delegation note', async () => {
    wrap(<AccessMethodsSection />);
    expect(await screen.findByTestId('access-method-local')).toHaveTextContent('LOCAL_AUTH_ENABLED');
    expect(screen.getByTestId('access-method-keycloak')).toHaveTextContent('KEYCLOAK_ENABLED');
    expect(screen.getByTestId('access-method-keycloak').querySelector('.badge-warning')).not.toBeNull(); // enabled but not usable
    expect(screen.getByTestId('access-users-link').querySelector('a')).toHaveAttribute('href', '/users');
    expect(screen.queryAllByRole('textbox')).toHaveLength(0); // read only
  });
  it('roles: READ from GET /users/roles (the endpoint the UI never used), each with its label', async () => {
    wrap(<RolesSection />);
    expect(await screen.findByTestId('role-ADMIN')).toBeInTheDocument();
    expect(screen.getByTestId('role-VIEWER')).toBeInTheDocument();
    expect(api.getRoles).toHaveBeenCalled();
  });
  it('emergency access: minutes in the grid, ITS save sends ONLY { emergencyAccessDurationMs } (MaintenanceSection\'s payload, unchanged)', async () => {
    const user = userEvent.setup();
    wrap(<MaintenanceGroupSection group="emergency" />);
    const input = await screen.findByRole('spinbutton');
    expect(input).toHaveValue(240);
    fireEvent.change(input, { target: { value: '60' } }); // (an emptied field falls back to the default, as before)
    await user.click(within(screen.getByTestId('settings-save-bar')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ emergencyAccessDurationMs: 60 * 60_000 });
  });
});
