// SPDX-License-Identifier: AGPL-3.0-or-later
/** V1: the picker shows the supported range and the server default, warns on a mirror, blocks an out-of-range tag. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TraefikImageSection from './TraefikImageSection';

const api = vi.hoisted(() => ({
  settingsApi: { getSettings: vi.fn(), updateSettings: vi.fn() },
  traefikApi: { getAvailableVersions: vi.fn(), getTraefikImagePolicy: vi.fn() },
}));
vi.mock('../../services/api', () => api);
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${Object.values(p).join('|')}` : k) }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, string> }) => <span>{`${i18nKey}|${values?.image ?? ''}`}</span>,
}));

const renderSection = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TraefikImageSection /></QueryClientProvider>);
const imageInput = () => screen.getByPlaceholderText('traefik:v3.7.13');

beforeEach(() => {
  vi.clearAllMocks();
  api.settingsApi.getSettings.mockResolvedValue({ data: { traefikImage: null } });
  api.settingsApi.updateSettings.mockResolvedValue({ data: {} });
  api.traefikApi.getTraefikImagePolicy.mockResolvedValue({ data: { defaultImage: 'traefik:v3.7.13', builtInDefault: 'traefik:v3.7.13', minVersion: 'v3.3.0', belowMajor: 4 } });
  api.traefikApi.getAvailableVersions.mockResolvedValue({ data: [{ tag: 'v3.7.13', image: 'traefik:v3.7.13' }, { tag: 'v3.3.0', image: 'traefik:v3.3.0' }] });
});

describe('TraefikImageSection', () => {
  it('default and supported range come from the server (no stale hard-coded v3.7.5)', async () => {
    renderSection();
    expect(await screen.findByTestId('traefik-range')).toHaveTextContent('settings:traefikImage.supportedRange|v3.3.0|v4');
    expect(screen.getByText('settings:traefikImage.description|traefik:v3.7.13')).toBeInTheDocument();
    expect(imageInput()).toBeInTheDocument();
  });
  it('a custom mirror → amber warning, still savable', async () => {
    renderSection();
    await screen.findByTestId('traefik-range');
    await userEvent.type(imageInput(), 'registry.corp.example/mirror/traefik:v3.7.13');
    expect(screen.getByTestId('traefik-image-custom')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    await waitFor(() => expect(api.settingsApi.updateSettings).toHaveBeenCalledWith({ traefikImage: 'registry.corp.example/mirror/traefik:v3.7.13' }));
  });
  it('an out-of-range official tag (v2.11) → error shown and save disabled', async () => {
    renderSection();
    await screen.findByTestId('traefik-range');
    await userEvent.type(imageInput(), 'traefik:v2.11.57');
    expect(screen.getByTestId('traefik-image-outOfRange')).toHaveTextContent('settings:traefikImage.outOfRange|v3.3.0|v4');
    expect(screen.getByRole('button', { name: 'common:save' })).toBeDisabled();
  });
  it('the picker lists what the server returns (already bounded) and a supported choice raises no warning', async () => {
    renderSection();
    await screen.findByTestId('traefik-range');
    await userEvent.click(screen.getByRole('button', { name: /settings:traefikImage.availableVersions/ }));
    const select = await screen.findByRole('combobox');
    expect([...select.querySelectorAll('option')].map((o) => o.value)).toEqual(['', 'traefik:v3.7.13', 'traefik:v3.3.0']);
    await userEvent.selectOptions(select, 'traefik:v3.3.0');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
