/**
 * Fix DELETE instance — removeInstanceContainer (containerLifecycle).
 *
 * La route DELETE /api/traefik/instances/:id supprimait la ligne en base sans
 * jamais supprimer le conteneur Docker (origine des orphelins). Le correctif
 * supprime le conteneur AVANT la transaction Prisma, avec ces sémantiques :
 *  - conteneur présent  → stop gracieux (si running) puis remove() SANS force ;
 *                         force uniquement en fallback si le remove gracieux échoue ;
 *  - conteneur absent    → no-op (warn), { removed: false }, pas d'erreur ;
 *  - erreur Docker réelle → propagée (la route abandonne avant la transaction).
 *
 * Le client Docker (singleton de dockerClient) est mocké via unstable_mockModule.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const stop = jest.fn<() => Promise<void>>();
const remove = jest.fn<(opts?: { force?: boolean }) => Promise<void>>();
let containers: Array<{ Id: string; Names: string[]; State: string }> = [];

const fakeDocker = {
  listContainers: async ({ filters }: { filters?: { name?: string[] } } = {}) => {
    const needle = filters?.name?.[0];
    // Reproduit le SUBSTRING match de l'API Docker.
    return needle
      ? containers.filter(c => c.Names.some(n => n.replace(/^\//, '').includes(needle)))
      : containers;
  },
  getContainer: (_id: string) => ({ stop, remove }),
};

jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: fakeDocker,
  // findContainerByName réel (exact match) opérant sur le faux client injecté.
  findContainerByName: async (name: string, opts: { all?: boolean; client?: typeof fakeDocker } = {}) => {
    const client = opts.client ?? fakeDocker;
    const list = await client.listContainers({ filters: { name: [name] } });
    return list.find(c => c.Names.some(n => n.replace(/^\//, '') === name)) ?? null;
  },
  CONFIG_BASE_PATH: '/app/traefik-instances',
  TRAEFIK_IMAGE: 'traefik:v3.7.5',
  HOST_CONFIG_PATH: '/data',
  HOST_CERTS_PATH: '/certs',
}));

const { removeInstanceContainer } = await import('../src/services/traefik/containerLifecycle.js');

beforeEach(() => {
  stop.mockReset();
  remove.mockReset();
  stop.mockResolvedValue(undefined);
  remove.mockResolvedValue(undefined);
  containers = [];
});

describe('removeInstanceContainer', () => {
  it('conteneur présent et running → stop gracieux puis remove SANS force', async () => {
    containers = [{ Id: 'C1', Names: ['/traefik-app-demo'], State: 'running' }];
    const res = await removeInstanceContainer('traefik-app-demo');
    expect(res).toEqual({ removed: true });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    // Pas de force sur le chemin nominal (premier argument absent/undefined).
    expect(remove.mock.calls[0][0]).toBeUndefined();
  });

  it('conteneur présent mais arrêté → pas de stop, remove SANS force', async () => {
    containers = [{ Id: 'C1', Names: ['/traefik-app-demo'], State: 'exited' }];
    const res = await removeInstanceContainer('traefik-app-demo');
    expect(res).toEqual({ removed: true });
    expect(stop).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('ne vise jamais un sibling substring (-rollback / -dynamic)', async () => {
    containers = [
      { Id: 'ROLL', Names: ['/traefik-app-demo-rollback'], State: 'exited' },
      { Id: 'DYN', Names: ['/traefik-app-demo-dynamic'], State: 'running' },
    ];
    const res = await removeInstanceContainer('traefik-app-demo');
    // Aucun exact-match → no-op, ni stop ni remove sur les siblings.
    expect(res).toEqual({ removed: false });
    expect(stop).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('conteneur absent → no-op { removed: false }, aucune erreur', async () => {
    containers = [];
    await expect(removeInstanceContainer('traefik-gone')).resolves.toEqual({ removed: false });
    expect(stop).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('remove gracieux échoue → fallback remove({ force: true })', async () => {
    containers = [{ Id: 'C1', Names: ['/traefik-app-demo'], State: 'running' }];
    remove.mockRejectedValueOnce(new Error('container still terminating'));
    remove.mockResolvedValueOnce(undefined);
    const res = await removeInstanceContainer('traefik-app-demo');
    expect(res).toEqual({ removed: true });
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove.mock.calls[0][0]).toBeUndefined();        // 1er essai: gracieux
    expect(remove.mock.calls[1][0]).toEqual({ force: true }); // fallback: force
  });

  it('erreur Docker réelle (stop throw) → propagée (la route abandonnera avant la DB)', async () => {
    containers = [{ Id: 'C1', Names: ['/traefik-app-demo'], State: 'running' }];
    stop.mockRejectedValueOnce(new Error('daemon error'));
    await expect(removeInstanceContainer('traefik-app-demo')).rejects.toThrow('daemon error');
    expect(remove).not.toHaveBeenCalled(); // on n'a pas atteint le remove
  });

  it('fallback force échoue aussi → erreur propagée', async () => {
    containers = [{ Id: 'C1', Names: ['/traefik-app-demo'], State: 'running' }];
    remove.mockRejectedValueOnce(new Error('clean remove failed'));
    remove.mockRejectedValueOnce(new Error('force remove failed'));
    await expect(removeInstanceContainer('traefik-app-demo')).rejects.toThrow('force remove failed');
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
