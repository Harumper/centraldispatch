// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Part B — the info windows of cd-certs and of its CA: the engine's state (also when it is down), its
 * image and container, heartbeat, directory, what it serves to, its drift; the CA's directory and host.
 * Read only, from the status the layer already reads.
 */
import '../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CertManagerPopover from './CertManagerPopover';
import CaPopover from './CaPopover';

const api = vi.hoisted(() => ({ status: vi.fn() }));
vi.mock('../../services/api', () => ({ certManagerApi: { getStatus: api.status } }));
vi.mock('./CanvasWindow', () => ({ default: ({ children, header, testId }: { children: React.ReactNode; header: React.ReactNode; testId: string }) => <div data-testid={testId}>{header}{children}</div> }));

const wrap = (ui: React.ReactNode) => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider></MemoryRouter>);
const summary = { issuer: true, directory: 'https://acme-v02.api.letsencrypt.org/directory', masterTlsSource: 'CD_FILES', managed: 25, valid: 25, expired: 0, nextExpiry: null, failing: [{}], servedByMaster: { 'traefik-main': ['a.crt', 'b.crt'] }, pendingJobs: 2 };

describe('cd-certs info window (part B)', () => {
  it('state, image + container, directory, counts, targets, drift', async () => {
    api.status.mockResolvedValue({ alive: true, state: { active: true, beatAt: new Date().toISOString(), startedAt: '', driftReason: 'image differs', summary }, certificates: [], jobs: [], container: { image: 'cd/api:1.4.2', imageId: 'sha256:0123456789abcdef', state: 'running', status: 'Up 3 hours' } });
    wrap(<CertManagerPopover windowId="cert-manager" onClose={() => {}} />);
    expect(await screen.findByText('cd/api:1.4.2 (0123456789ab)')).toBeInTheDocument(); // once the status has arrived
    expect(screen.getByTestId('cm-state')).toHaveTextContent('Active');
    expect(screen.getByTestId('cert-manager-popover')).toHaveTextContent('25/25');
    expect(screen.getByTestId('cm-targets')).toHaveTextContent('traefik-main');
    expect(screen.getByTestId('cm-targets')).toHaveTextContent('2 certificates served');
    expect(screen.getByTestId('cm-drift')).toHaveTextContent('image differs');
  });
  it('the link opens the engine, in Settings › Certificates (the global TLS settings)', async () => {
    wrap(<CertManagerPopover windowId="cert-manager" onClose={() => {}} />);
    expect(await screen.findByTestId('cm-open-engine')).toHaveAttribute('href', '/settings/certificates/engine');
  });

  it('a cert-manager that does not respond still opens: « Not responding », no container', async () => {
    api.status.mockResolvedValue({ alive: false, state: { active: false, beatAt: new Date().toISOString(), startedAt: '', driftReason: null, summary: { ...summary, servedByMaster: {} } }, certificates: [], jobs: [], container: null });
    wrap(<CertManagerPopover windowId="cert-manager" onClose={() => {}} />);
    expect(await screen.findByText('no container')).toBeInTheDocument();
    expect(screen.getByTestId('cm-state')).toHaveTextContent('Not responding');
  });
});

describe('CA info window (part B)', () => {
  it('the directory and its host', () => {
    wrap(<CaPopover windowId="cert-ca" directory="https://acme-staging-v02.api.letsencrypt.org/directory" onClose={() => {}} />);
    expect(screen.getByTestId('ca-popover')).toHaveTextContent("Let's Encrypt (staging)");
    expect(screen.getByTestId('ca-directory')).toHaveTextContent('https://acme-staging-v02.api.letsencrypt.org/directory');
    expect(screen.getByTestId('ca-host')).toHaveTextContent('acme-staging-v02.api.letsencrypt.org');
  });
});
