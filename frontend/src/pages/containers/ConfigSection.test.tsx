// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Instance Configuration block: shows the running image with an up-to-date /
 * update-available badge and the container's REAL networks, and no longer
 * exposes the vestigial "Docker Network" column.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ConfigSection from './ConfigSection';
import { INITIAL_FORM_DATA } from './instanceFormTypes';
import type { TraefikInstance, InstanceVersionInfo } from '../../types/models';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
// Host-port lookup (React Query) is covered by HostPortWarning tests; not this block's concern.
vi.mock('../../hooks/useHostPortConflicts', () => ({ default: () => [] }));

const instance = {
  id: 'i1', name: 'beta', role: 'DISPATCHER', status: 'RUNNING', containerName: 'traefik-beta',
  parentId: 'm1', httpPort: 80, httpsPort: 443, domains: [{}, {}], dockerNetwork: null,
} as unknown as TraefikInstance;
const master = { id: 'm1', name: 'master' } as unknown as TraefikInstance;

function renderBlock(versionInfo?: InstanceVersionInfo, updateAvailable?: boolean) {
  return render(
    <ConfigSection instance={instance} formData={INITIAL_FORM_DATA} setFormData={() => {}} isEditing={false}
      onStartEdit={() => {}} onCancel={() => {}} onSubmit={() => {}} masterInstances={[master]} isPending={false}
      versionInfo={versionInfo} updateAvailable={updateAvailable} />
  );
}

const running: InstanceVersionInfo = {
  version: 'v3.7.13', image: 'traefik:v3.7.13', imageId: 'sha256:abcdef0123456789deadbeef', status: 'RUNNING',
  networks: ['cd-ctrl-beta', 'cd-ext-lan'],
};

describe('ConfigSection', () => {
  it('shows the running image tag, a short digest in the title and an up-to-date badge', () => {
    renderBlock(running, false);
    const image = screen.getByText('traefik:v3.7.13');
    expect(image).toHaveAttribute('title', 'containers:config.imageDigest: abcdef012345');
    expect(screen.getByText('containers:config.upToDate')).toBeInTheDocument();
    expect(screen.queryByText('containers:config.updateAvailable')).toBeNull();
  });

  it('flags an available update from the scan status', () => {
    renderBlock(running, true);
    expect(screen.getByText('containers:config.updateAvailable')).toBeInTheDocument();
  });

  it('lists the REAL networks instead of the dead Docker Network column', () => {
    renderBlock(running, false);
    expect(screen.getByText('cd-ctrl-beta, cd-ext-lan')).toBeInTheDocument();
    expect(screen.queryByText('containers:config.dockerNetwork')).toBeNull();
    expect(screen.queryByText('N/A')).toBeNull();
  });

  it('shows "not deployed" and N/A networks when there is no container', () => {
    renderBlock({ version: null, status: 'NOT_DEPLOYED', networks: [] }, false);
    expect(screen.getByText('containers:config.notDeployed')).toBeInTheDocument();
    expect(screen.getByText('N/A')).toBeInTheDocument();
  });

  it('stays neutral while the version query has not answered yet', () => {
    renderBlock(undefined, false);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('containers:config.upToDate')).toBeNull();
    expect(screen.getByText('N/A')).toBeInTheDocument();
  });
});
