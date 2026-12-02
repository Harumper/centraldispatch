// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A — le scan est strictement read-only.
 *
 * checkAllUpdates mêlait détection (read-only) et recreate (updateInstance).
 * Le split :
 *  - scanForUpdates  = détecter + notifier + logger, JAMAIS d'updateInstance ;
 *  - runAutoUpdates  = le seul chemin qui mute (updateInstance), appelé par AUCUN
 *                      scan (câblé au Lot B).
 *
 * On prouve la séparation dans les deux sens : un scan avec une instance
 * "update available" ne déclenche AUCUN updateInstance ; runAutoUpdates avec
 * autoUpdate=true le déclenche ; avec autoUpdate=false, la garde tient.
 *
 * Toutes les dépendances de scheduledCheck sont mockées via unstable_mockModule.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

interface FakeInstance { id: string; name: string; containerName: string; status: string; }
let instances: FakeInstance[] = [];

// --- prisma ---
const findMany = jest.fn(async () => instances);
const logCreate = jest.fn(async () => ({}));
const configUpdate = jest.fn(async () => ({}));
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    traefikInstance: { findMany },
    containerUpdateLog: { create: logCreate, findFirst: async () => null },
    containerUpdateConfig: { update: configUpdate }
  }
}));

// --- dockerode ---
const fakeDocker = {
  getContainer: (_id: string) => ({
    inspect: async () => ({ Config: { Image: 'traefik:v3.7.5' }, Image: 'sha256:localid' })
  })
};
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));

// --- notifications (no-op, on vérifie juste qu'elles ne mutent rien) ---
const notifyAvailable = jest.fn(async () => {});
const notifyUpdated = jest.fn(async () => {});
jest.unstable_mockModule('../src/services/notificationService.js', () => ({
  notifyContainerUpdateAvailable: notifyAvailable,
  notifyContainerUpdated: notifyUpdated
}));

// --- comparateur (Lot D) : renvoie "update disponible" ---
const checkContainerUpdate = jest.fn(async () => ({
  updateAvailable: true,
  status: 'update-available' as const,
  reason: null,
  localDigest: 'sha256:local',
  remoteDigest: 'sha256:remote',
  comparison: 'config' as const,
  error: null
}));
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({
  checkContainerUpdate
}));

// --- LE spy central : updateInstance (mutation) ---
const updateInstance = jest.fn(async () => ({ success: true }));
jest.unstable_mockModule('../src/services/containerUpdate/updateOperations.js', () => ({
  updateInstance
}));

// --- dockerClient ---
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  findContainerByName: async () => ({ Id: 'C1', Image: 'traefik:v3.7.5', State: 'running' }),
  TRAEFIK_IMAGE: 'traefik:v3.7.5'
}));

const { scanForUpdates, runAutoUpdates } = await import('../src/services/containerUpdate/scheduledCheck.js');

type Cfg = Parameters<typeof scanForUpdates>[0];
function makeConfig(over: Partial<Cfg> = {}): Cfg {
  return {
    enabled: true,
    autoUpdate: false,
    excludeInstances: [],
    notifyOnAvailable: false,
    notifyOnUpdate: false,
    notifyOnFailure: false,
    maintenanceWindowEnabled: false, // fenêtre désactivée → isInMaintenanceWindow = true
    maintenanceWindowStart: 2,
    maintenanceWindowEnd: 5,
    ...over
  } as Cfg;
}

beforeEach(() => {
  updateInstance.mockClear();
  notifyUpdated.mockClear();
  notifyAvailable.mockClear();
  checkContainerUpdate.mockClear();
  instances = [{ id: 'i1', name: 'demo', containerName: 'traefik-demo', status: 'RUNNING' }];
});

describe('Lot A — séparation scan / auto-update', () => {
  it('scanForUpdates détecte un update MAIS n’appelle JAMAIS updateInstance', async () => {
    const res = await scanForUpdates(makeConfig({ autoUpdate: true })); // même avec autoUpdate=true !

    expect(res.checked).toBe(1);
    expect(res.updates).toHaveLength(1);
    expect(res.updates[0].instanceId).toBe('i1');
    // Cœur de la garantie structurelle : aucune mutation depuis un scan.
    expect(updateInstance).not.toHaveBeenCalled();
  });

  it('runAutoUpdates avec autoUpdate=true → updateInstance appelé (l’action vit hors du scan)', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: true }));

    expect(updateInstance).toHaveBeenCalledTimes(1);
    expect(updateInstance).toHaveBeenCalledWith('i1');
    expect(res.updated).toBe(1);
  });

  it('runAutoUpdates avec autoUpdate=false → updateInstance PAS appelé (garde conservée)', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: false }));

    expect(updateInstance).not.toHaveBeenCalled();
    expect(res.updated).toBe(0);
  });
});
