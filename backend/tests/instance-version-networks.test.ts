// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Instance detail — real image + real networks.
 *
 * The `dockerNetwork` column is vestigial since A2 (the deployment attaches the
 * preflight plan, cd-ctrl-* + cd-ext-*), so the UI must read what the container
 * is ACTUALLY attached to. getTraefikVersion and getInstanceStatus now return
 * `networks` from Docker itself. dockerode and prisma are mocked.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

let containers: Array<Record<string, unknown>> = [];
let inspectResult: Record<string, unknown> = {};

const fakeDocker = {
  listContainers: async () => containers,
  getContainer: (_id: string) => ({ inspect: async () => inspectResult }),
  getImage: (_ref: string) => ({ inspect: async () => ({ Config: { Labels: { 'org.opencontainers.image.version': 'v3.7.13' } } }) }),
};
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: fakeDocker,
  findContainerByName: async (name: string) =>
    containers.find(c => (c.Names as string[]).some(n => n.replace(/^\//, '') === name)) ?? null,
  CONFIG_BASE_PATH: '/app/traefik-instances',
  TRAEFIK_IMAGE: 'traefik:v3.7.5',
  HOST_CONFIG_PATH: '/data',
  HOST_CERTS_PATH: '/certs',
}));
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: { traefikInstance: { findUnique: async () => ({ id: 'i1', name: 'beta', containerName: 'traefik-beta', dockerNetwork: null }) } },
}));

const { getTraefikVersion, getInstanceStatus } = await import('../src/services/traefik/containerLifecycle.js');

beforeEach(() => {
  containers = [{
    Id: 'C1', Names: ['/traefik-beta'], State: 'running', Created: 1700000000, Ports: [],
    NetworkSettings: { Networks: { 'cd-ctrl-beta': {}, 'cd-ext-lan': {} } },
  }];
  inspectResult = {
    Config: { Image: 'traefik:v3.7.13' }, Image: 'sha256:abcdef0123456789', Created: '2026-09-01T00:00:00Z',
    NetworkSettings: { Networks: { 'cd-ctrl-beta': {}, 'cd-ext-lan': {} } },
  };
});

describe('getTraefikVersion', () => {
  it('returns the running image, its id and the REAL networks of the container', async () => {
    const info = await getTraefikVersion('i1');
    expect(info).toMatchObject({
      version: 'v3.7.13', image: 'traefik:v3.7.13', imageId: 'sha256:abcdef0123456789', status: 'RUNNING',
      networks: ['cd-ctrl-beta', 'cd-ext-lan'],
    });
  });

  it('reports NOT_DEPLOYED with no networks when the container is absent', async () => {
    containers = [];
    expect(await getTraefikVersion('i1')).toEqual({ version: null, status: 'NOT_DEPLOYED', networks: [] });
  });

  it('falls back to the image tag when the OCI version label is missing', async () => {
    fakeDocker.getImage = () => ({ inspect: async () => ({ Config: { Labels: {} } }) });
    expect((await getTraefikVersion('i1')).version).toBe('v3.7.13');
  });
});

describe('getInstanceStatus', () => {
  it('exposes the networks from the listed container (no extra inspect)', async () => {
    expect(await getInstanceStatus('i1')).toMatchObject({ status: 'RUNNING', containerId: 'C1', networks: ['cd-ctrl-beta', 'cd-ext-lan'] });
  });

  it('tolerates a container without NetworkSettings', async () => {
    delete containers[0].NetworkSettings;
    expect((await getInstanceStatus('i1')).networks).toEqual([]);
  });
});
