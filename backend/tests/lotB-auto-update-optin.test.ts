// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot B — auto-update opt-in PAR INSTANCE (AND-gate strict).
 *
 * runAutoUpdates ne met à jour une instance QUE si les trois conditions tiennent :
 *   (a) master switch global ON (config.autoUpdate) ;
 *   (b) l'instance a opté (TraefikInstance.autoUpdate === true) ;
 *   (c) on est dans la fenêtre de maintenance.
 * Aucun interrupteur n'agit seul. Prouvé ici avec 2 instances (une opt-in, une non).
 *
 * Dépendances de scheduledCheck mockées via unstable_mockModule.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

interface FakeInstance { id: string; name: string; containerName: string; status: string; autoUpdate: boolean; }
let instances: FakeInstance[] = [];

// prisma : findMany distingue le scan (tout RUNNING) de la requête opt-in (autoUpdate:true)
const findMany = jest.fn(async (args?: { where?: { autoUpdate?: boolean } }) => {
  if (args?.where?.autoUpdate === true) {
    return instances.filter((i) => i.autoUpdate).map((i) => ({ id: i.id }));
  }
  return instances;
});
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    traefikInstance: { findMany },
    containerUpdateLog: { create: async () => ({}), findFirst: async () => null },
    containerUpdateConfig: { update: async () => ({}) }
  }
}));

jest.unstable_mockModule('dockerode', () => ({
  default: jest.fn(() => ({
    getContainer: (_id: string) => ({
      inspect: async () => ({ Config: { Image: 'traefik:v3.7.5' }, Image: 'sha256:localid' })
    })
  }))
}));

jest.unstable_mockModule('../src/services/notificationService.js', () => ({
  notifyContainerUpdateAvailable: async () => {},
  notifyContainerUpdated: async () => {}
}));

// comparateur : update disponible pour toutes les instances
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({
  checkContainerUpdate: async () => ({
    updateAvailable: true, status: 'update-available' as const, reason: null,
    localDigest: 'sha256:l', remoteDigest: 'sha256:r', comparison: 'config' as const, error: null
  })
}));

const updateInstance = jest.fn(async () => ({ success: true }));
jest.unstable_mockModule('../src/services/containerUpdate/updateOperations.js', () => ({ updateInstance }));

jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  findContainerByName: async () => ({ Id: 'C1', Image: 'traefik:v3.7.5', State: 'running' }),
  TRAEFIK_IMAGE: 'traefik:v3.7.5'
}));

const { runAutoUpdates } = await import('../src/services/containerUpdate/scheduledCheck.js');

type Cfg = Parameters<typeof runAutoUpdates>[0];
function makeConfig(over: Partial<Cfg> = {}): Cfg {
  return {
    enabled: true,
    autoUpdate: true, // master ON par défaut
    notifyOnAvailable: false,
    notifyOnUpdate: false,
    notifyOnFailure: false,
    maintenanceWindowEnabled: false, // fenêtre ouverte
    maintenanceWindowStart: 2,
    maintenanceWindowEnd: 5,
    ...over
  } as Cfg;
}

beforeEach(() => {
  updateInstance.mockClear();
  findMany.mockClear();
  // i1 opt-in, i2 NON opt-in — les deux ont un update dispo
  instances = [
    { id: 'i1', name: 'opted-in', containerName: 'traefik-i1', status: 'RUNNING', autoUpdate: true },
    { id: 'i2', name: 'not-opted', containerName: 'traefik-i2', status: 'RUNNING', autoUpdate: false }
  ];
});

describe('Lot B — AND-gate opt-in par instance', () => {
  it('master ON → met à jour SEULEMENT l’instance opt-in (i1), jamais i2', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: true }));

    expect(updateInstance).toHaveBeenCalledTimes(1);
    expect(updateInstance).toHaveBeenCalledWith('i1');
    expect(updateInstance).not.toHaveBeenCalledWith('i2');
    expect(res.updated).toBe(1);
    expect(res.total).toBe(1); // une seule cible opt-in
  });

  it('master OFF → aucune mise à jour, même pour une instance opt-in', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: false }));

    expect(updateInstance).not.toHaveBeenCalled();
    expect(res.updated).toBe(0);
    expect(res.total).toBe(0);
  });

  it('hors fenêtre de maintenance → aucune mise à jour (la cible est comptée mais pas updatée)', async () => {
    // start==end → fenêtre toujours fermée, déterministe (indépendant de l’heure réelle).
    const res = await runAutoUpdates(makeConfig({
      autoUpdate: true, maintenanceWindowEnabled: true, maintenanceWindowStart: 0, maintenanceWindowEnd: 0
    }));

    expect(updateInstance).not.toHaveBeenCalled();
    expect(res.updated).toBe(0);
    expect(res.total).toBe(1);
  });

  it('progress callback reçoit l’avancement sur les cibles opt-in', async () => {
    const calls: Array<[number, number, string]> = [];
    await runAutoUpdates(makeConfig({ autoUpdate: true }), (p, t, name) => calls.push([p, t, name]));

    expect(calls).toEqual([[1, 1, 'opted-in']]);
  });
});
