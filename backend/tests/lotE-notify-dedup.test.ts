// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot E — une notification par (instance, digest), pas par scan.
 *
 * scanForUpdates re-notifiait à CHAQUE scan tant qu'un digest restait non
 * appliqué : même re-push de `v3.7.5` = alerte Discord quotidienne, indéfiniment.
 * La dédup lit containerUpdateLog : un digest déjà loggé "available" pour cette
 * instance par un scan ANTÉRIEUR n'est pas ré-annoncé. La clé est (instance,
 * digest) : un NOUVEAU digest (2e re-push) est bien annoncé. La liste `updates`
 * retournée reste complète (UI "pending", cibles de runAutoUpdates).
 *
 * Le log Prisma est simulé en mémoire pour reproduire l'enchaînement réel :
 * la ligne du scan courant est créée APRÈS la lecture de dédup.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

interface LogRow { instanceId: string; newDigest: string | null; updateAvailable: boolean; checkedAt: Date; }
let logRows: LogRow[] = [];
let remoteDigest = 'sha256:remote-A';

// --- prisma : log en mémoire, fidèle à l'ordre lecture → écriture du scan ---
const findFirst = jest.fn(async (args: { where: { instanceId: string; newDigest: string; updateAvailable: boolean } }) => {
  const w = args.where;
  return logRows.find(r => r.instanceId === w.instanceId && r.newDigest === w.newDigest && r.updateAvailable === w.updateAvailable) ?? null;
});
const logCreate = jest.fn(async (args: { data: Omit<LogRow, 'checkedAt'> }) => {
  logRows.push({ ...args.data, checkedAt: new Date() });
  return {};
});
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    traefikInstance: { findMany: async () => [{ id: 'i1', name: 'demo', containerName: 'traefik-demo', status: 'RUNNING' }] },
    containerUpdateLog: { create: logCreate, findFirst },
    containerUpdateConfig: { update: async () => ({}) }
  }
}));

// --- dockerode ---
jest.unstable_mockModule('dockerode', () => ({
  default: jest.fn(() => ({
    getContainer: (_id: string) => ({
      inspect: async () => ({ Config: { Image: 'traefik:v3.7.5' }, Image: 'sha256:localid' })
    })
  }))
}));

// --- notifieur : LE spy du lot ---
const notifyAvailable = jest.fn(async () => {});
jest.unstable_mockModule('../src/services/notificationService.js', () => ({
  notifyContainerUpdateAvailable: notifyAvailable,
  notifyContainerUpdated: async () => {}
}));

// --- comparateur (Lot D) : "update disponible" avec un digest remote pilotable ---
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({
  checkContainerUpdate: async () => ({
    updateAvailable: true,
    status: 'update-available' as const,
    reason: null,
    localDigest: 'sha256:local',
    remoteDigest,
    comparison: 'config' as const,
    error: null
  })
}));

jest.unstable_mockModule('../src/services/containerUpdate/updateOperations.js', () => ({
  updateInstance: async () => ({ success: true })
}));

jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  findContainerByName: async () => ({ Id: 'C1', Image: 'traefik:v3.7.5', State: 'running' }),
  TRAEFIK_IMAGE: 'traefik:v3.7.5'
}));

const { scanForUpdates } = await import('../src/services/containerUpdate/scheduledCheck.js');

type Cfg = Parameters<typeof scanForUpdates>[0];
const config: Cfg = {
  enabled: true,
  autoUpdate: false,
  notifyOnAvailable: true,
  notifyOnUpdate: false,
  notifyOnFailure: false,
  maintenanceWindowEnabled: false
};

beforeEach(() => {
  logRows = [];
  remoteDigest = 'sha256:remote-A';
  notifyAvailable.mockClear();
  findFirst.mockClear();
  logCreate.mockClear();
});

describe('Lot E — dédup des notifications par (instance, digest)', () => {
  it('2 scans consécutifs, même digest → 1 seule notification', async () => {
    await scanForUpdates(config);
    await scanForUpdates(config);

    expect(notifyAvailable).toHaveBeenCalledTimes(1);
    expect(notifyAvailable).toHaveBeenCalledWith('demo', 'traefik:v3.7.5', 'sha256:remote-A');
    // Chaque scan a bien loggé sa ligne : la dédup ne supprime pas l'historique.
    expect(logCreate).toHaveBeenCalledTimes(2);
  });

  it('le digest change entre 2 scans → une NOUVELLE notification (la dédup ne masque pas un vrai re-push)', async () => {
    await scanForUpdates(config);
    remoteDigest = 'sha256:remote-B';
    await scanForUpdates(config);
    await scanForUpdates(config); // B déjà vu → silence

    expect(notifyAvailable).toHaveBeenCalledTimes(2);
    expect(notifyAvailable.mock.calls.map(c => (c as unknown[])[2])).toEqual(['sha256:remote-A', 'sha256:remote-B']);
  });

  it('la liste `updates` reste complète même quand la notification est supprimée', async () => {
    await scanForUpdates(config);
    const second = await scanForUpdates(config);

    expect(notifyAvailable).toHaveBeenCalledTimes(1);
    expect(second.checked).toBe(1);
    expect(second.updates).toHaveLength(1);
    expect(second.updates[0].instanceId).toBe('i1');
    expect(second.updates[0].remoteDigest).toBe('sha256:remote-A');
  });

  it('notifyOnAvailable=false → jamais de notification, même la première fois', async () => {
    await scanForUpdates({ ...config, notifyOnAvailable: false });
    expect(notifyAvailable).not.toHaveBeenCalled();
  });
});
