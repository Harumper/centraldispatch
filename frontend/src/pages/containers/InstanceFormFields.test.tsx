// SPDX-License-Identifier: AGPL-3.0-or-later
/** P2: the instance forms warn when a port is already taken on the Docker host (any container). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import InstanceFormFields from './InstanceFormFields';
import ConfigSection from './ConfigSection';
import { INITIAL_FORM_DATA, type InstanceFormData } from './instanceFormTypes';
import type { TraefikInstance } from '../../types/models';

const api = vi.hoisted(() => ({ traefikApi: { getHostPorts: vi.fn() }, containerUpdatesApi: {} }));
vi.mock('../../services/api', () => api);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${Object.values(p).join('|')}` : k) }) }));
vi.mock('./WafFormFields', () => ({ default: () => null }));
vi.mock('./DockerProviderFields', () => ({ default: () => null }));

const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
function NewForm() {
  const [formData, setFormData] = useState<InstanceFormData>(INITIAL_FORM_DATA);
  return <InstanceFormFields formData={formData} setFormData={setFormData} masterInstances={[]} />;
}

beforeEach(() => {
  api.traefikApi.getHostPorts.mockReset();
  api.traefikApi.getHostPorts.mockResolvedValue({ data: { ports: [{ port: 80, proto: 'tcp', container: 'other-proxy', instance: null }] } });
});

describe('new instance form', () => {
  it('Master on 80 while a foreign container holds it → warning naming the port and the container; 8080 → gone', async () => {
    wrap(<NewForm />);
    const warning = await screen.findByTestId('host-port-warning');
    expect(warning).toHaveTextContent('hostPorts.taken|80|');
    expect(warning).toHaveTextContent('hostPorts.ownerContainer|other-proxy');
    const http = screen.getByLabelText('form.httpPort');
    await userEvent.clear(http); await userEvent.type(http, '8080');
    await waitFor(() => expect(screen.queryByTestId('host-port-warning')).not.toBeInTheDocument());
  });
  it('a free host → no warning; a lookup failure → no warning either', async () => {
    api.traefikApi.getHostPorts.mockResolvedValue({ data: { ports: [] } });
    const { unmount } = wrap(<NewForm />);
    await waitFor(() => expect(api.traefikApi.getHostPorts).toHaveBeenCalled());
    expect(screen.queryByTestId('host-port-warning')).not.toBeInTheDocument();
    unmount();
    api.traefikApi.getHostPorts.mockRejectedValue(new Error('docker down'));
    wrap(<NewForm />);
    await waitFor(() => expect(api.traefikApi.getHostPorts).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('host-port-warning')).not.toBeInTheDocument();
  });
});

describe('edit form (ConfigSection)', () => {
  it('asks the host ports WITHOUT the instance\'s own container', async () => {
    api.traefikApi.getHostPorts.mockResolvedValue({ data: { ports: [] } });
    const instance = { id: 'i1', name: 'edge', role: 'MASTER', parentId: null, httpPort: 80, httpsPort: 443, domains: [] } as unknown as TraefikInstance;
    wrap(<ConfigSection instance={instance} formData={{ ...INITIAL_FORM_DATA, role: 'MASTER' }} setFormData={() => {}} isEditing
      onStartEdit={() => {}} onCancel={() => {}} onSubmit={() => {}} masterInstances={[]} isPending={false} />);
    await waitFor(() => expect(api.traefikApi.getHostPorts).toHaveBeenCalledWith('i1'));
  });
});
