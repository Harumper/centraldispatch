/**
 * Lot C2 — regression of lot CM: a Dispatcher's broker channel (`cd-acme-<dispatcher>`) joins the API
 * under `cd-api` (the broker stays in the API), never the cert-manager. Docker fully faked — nothing
 * reaches the real daemon.
 */
import { describe, it, expect, jest } from '@jest/globals';
import os from 'node:os';

const created: string[] = [];
const joined: Array<[string, string]> = [];
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: {}, CONFIG_BASE_PATH: '/tmp', HOST_CONFIG_PATH: '/tmp', HOST_CERTS_PATH: '/tmp', TRAEFIK_IMAGE: 'traefik:test', LEGACY_FLAT_NETWORK: 'traefik_network',
  findContainerByName: async (name: string) => (name === 'traefik-lab' ? { Id: 'disp-id' } : null),
  ensureControlNetwork: async (n: string) => { created.push(n); }, connectContainerToNetwork: async (n: string, c: string) => { joined.push([n, c]); },
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, disconnectContainerFromNetwork: async () => {}, removeNetworkIfExists: async () => {}, listNetworkContainerNames: async () => [],
}));
const { ensureApiChannel } = await import('../src/services/certSocle/master/acmeChannel.js');

describe('lot C2 — the Dispatcher broker channel', () => {
  it('cd-acme-<dispatcher> holds the Dispatcher and the API (alias cd-api) — not cd-certs', async () => {
    const connects: unknown[] = [];
    const client = {
      getContainer: (id: string) => ({ inspect: async () => (id === os.hostname() ? { Id: 'api-id' } : { Id: id }) }),
      getNetwork: () => ({ inspect: async () => ({ Containers: {} }), connect: async (o: unknown) => { connects.push(o); } }),
    };
    expect(await ensureApiChannel({ containerName: 'traefik-lab' }, client as never)).toBe(true);
    expect([created, joined]).toEqual([['cd-acme-lab'], [['cd-acme-lab', 'traefik-lab']]]);
    expect(connects).toEqual([{ Container: 'api-id', EndpointConfig: { Aliases: ['cd-api'] } }]);
  });
  it('a Dispatcher not deployed yet → nothing created', async () => {
    created.length = 0;
    expect(await ensureApiChannel({ containerName: 'traefik-none' }, {} as never)).toBe(false);
    expect(created).toEqual([]);
  });
});
