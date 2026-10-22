// SPDX-License-Identifier: AGPL-3.0-or-later
/** G2 — Globalping settings: admin-only opt-in, target, measurement mode (HTTP by default), write-only token (never displayed). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GlobalpingSection from './GlobalpingSection';
import { useAuthStore } from '../../stores/authStore';

const api = vi.hoisted(() => ({ settingsApi: { getSettings: vi.fn(), updateSettings: vi.fn() } }));
vi.mock('../../services/api', () => api);
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GlobalpingSection /></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', email: 'a@b.c', role: 'ADMIN' } } as never);
  api.settingsApi.getSettings.mockResolvedValue({ data: { globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingTokenSet: true } });
  api.settingsApi.updateSettings.mockResolvedValue({ data: {} });
});

describe('GlobalpingSection', () => {
  it('admin only; prefilled from settings; the stored token is NEVER displayed, only its presence', async () => {
    useAuthStore.setState({ user: { id: 'u2', email: 'o@b.c', role: 'OPERATOR' } } as never);
    const operator = wrap();
    expect(screen.getByTestId('globalping-admin-only')).toHaveTextContent('settings:adminOnly'); // settings socle: said, never a blank view
    expect(screen.queryByLabelText('settings:globalping.target')).toBeNull();
    operator.unmount();
    useAuthStore.setState({ user: { id: 'u1', email: 'a@b.c', role: 'ADMIN' } } as never);
    wrap();
    await waitFor(() => expect(screen.getByLabelText('settings:globalping.target')).toHaveValue('cd.example'));
    expect(screen.getByLabelText('settings:globalping.enable')).toBeChecked();
    expect(screen.getByTestId('gp-token-set')).toBeInTheDocument();
    expect(screen.getByLabelText('settings:globalping.token')).toHaveValue('');
  });
  it('save: sends enable + target, the token ONLY when typed; clear sends ""', async () => {
    wrap();
    await waitFor(() => expect(screen.getByLabelText('settings:globalping.target')).toHaveValue('cd.example'));
    expect(screen.getByRole('button', { name: 'common:save' })).toBeDisabled(); // settings socle: nothing changed, nothing to save
    await userEvent.clear(screen.getByLabelText('settings:globalping.target'));
    await userEvent.type(screen.getByLabelText('settings:globalping.target'), 'cd2.example');
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    expect(api.settingsApi.updateSettings).toHaveBeenCalledWith({ globalpingEnabled: true, globalpingTarget: 'cd2.example', globalpingMode: 'HTTP' });
    await userEvent.type(screen.getByLabelText('settings:globalping.token'), 'gp_new');
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    expect(api.settingsApi.updateSettings).toHaveBeenLastCalledWith({ globalpingEnabled: true, globalpingTarget: 'cd2.example', globalpingMode: 'HTTP', globalpingToken: 'gp_new' });
    await userEvent.click(screen.getByRole('button', { name: 'settings:globalping.tokenClear' }));
    expect(api.settingsApi.updateSettings).toHaveBeenLastCalledWith({ globalpingToken: '' });
  });
  it('mode: HTTP (recommended) by default when none is stored, the stored one prefilled, PING sent when chosen', async () => {
    const first = wrap();
    await waitFor(() => expect(screen.getByLabelText('settings:globalping.mode')).toHaveValue('HTTP'));
    expect(screen.getByRole('option', { name: 'settings:globalping.modeHttp' })).toBeInTheDocument();
    first.unmount();
    api.settingsApi.getSettings.mockResolvedValue({ data: { globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingMode: 'PING' } });
    wrap();
    await waitFor(() => expect(screen.getByLabelText('settings:globalping.mode')).toHaveValue('PING'));
    await userEvent.selectOptions(screen.getByLabelText('settings:globalping.mode'), 'HTTP');
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    expect(api.settingsApi.updateSettings).toHaveBeenLastCalledWith({ globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingMode: 'HTTP' });
  });
});
