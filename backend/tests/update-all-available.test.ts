// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * "Update all" — target 'all-available' de runAutoUpdates.
 *
 * Garde-fous prouvés ici :
 *  - cible UNIQUEMENT les instances dont le scan renvoie updateAvailable (i3, à
 *    jour, n'est JAMAIS recréée) ;
 *  - ignore l'opt-in (i2 non opt-in est mise à jour), la fenêtre de maintenance
 *    et le master switch (marche master OFF) ;
 *  - strictement séquentiel (jamais deux updateInstance en vol) ;
 *  - onTargets reçoit la liste AVANT le premier recreate ;
 *  - la cible par défaut ('opt-in') garde le comportement Lot B à l'identique.
 *
 * Même jeu de mocks que lotB-auto-update-optin.test.ts.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

interface FakeInstance { id: string; name: string; containerName: string; status: string; autoUpdate: boolean; }
let instances: FakeInstance[] = [];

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

// Le conteneur de i3 est à jour ; i1 et i2 ont un update disponible.
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({
  checkContainerUpdate: async (containerId: string) => {
    const available = containerId !== 'C-i3';
    return {
      updateAvailable: available, status: available ? 'update-available' as const : 'up-to-date' as const, reason: null,
      localDigest: 'sha256:l', remoteDigest: available ? 'sha256:r' : 'sha256:l', comparison: 'config' as const, error: null
    };
  }
}));

// updateInstance asynchrone avec un délai réel pour détecter tout chevauchement.
let inFlight = 0;
let maxInFlight = 0;
const order: string[] = [];
const updateInstance = jest.fn(async (id: string) => {
  inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
  order.push(id);
  await new Promise((r) => setTimeout(r, 5));
  inFlight--;
  return { success: true };
});
jest.unstable_mockModule('../src/services/containerUpdate/updateOperations.js', () => ({ updateInstance }));

jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  findContainerByName: async (name: string) => ({ Id: `C-${name.replace('traefik-', '')}`, Image: 'traefik:v3.7.5', State: 'running' }),
  TRAEFIK_IMAGE: 'traefik:v3.7.5'
}));

const { runAutoUpdates } = await import('../src/services/containerUpdate/scheduledCheck.js');

type Cfg = Parameters<typeof runAutoUpdates>[0];
function makeConfig(over: Partial<Cfg> = {}): Cfg {
  return {
    enabled: true, autoUpdate: false, // master OFF par défaut ici
    notifyOnAvailable: false, notifyOnUpdate: false, notifyOnFailure: false,
    maintenanceWindowEnabled: false, maintenanceWindowStart: 2, maintenanceWindowEnd: 5,
    ...over
  } as Cfg;
}

beforeEach(() => {
  updateInstance.mockClear(); findMany.mockClear();
  inFlight = 0; maxInFlight = 0; order.length = 0;
  instances = [
    { id: 'i1', name: 'opted-in', containerName: 'traefik-i1', status: 'RUNNING', autoUpdate: true },
    { id: 'i2', name: 'not-opted', containerName: 'traefik-i2', status: 'RUNNING', autoUpdate: false },
    { id: 'i3', name: 'up-to-date', containerName: 'traefik-i3', status: 'RUNNING', autoUpdate: true }
  ];
});

describe('target all-available — "update all" manuel', () => {
  it('master OFF → met à jour i1 ET i2 (opt-in ignoré), JAMAIS i3 qui est à jour', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: false }), undefined, { target: 'all-available' });

    expect(order).toEqual(['i1', 'i2']);
    expect(updateInstance).not.toHaveBeenCalledWith('i3');
    expect(res).toEqual({ updated: 2, total: 2 });
  });

  it('ignore la fenêtre de maintenance fermée', async () => {
    const res = await runAutoUpdates(
      makeConfig({ maintenanceWindowEnabled: true, maintenanceWindowStart: 0, maintenanceWindowEnd: 0 }),
      undefined, { target: 'all-available' }
    );
    expect(res).toEqual({ updated: 2, total: 2 });
  });

  it('reste strictement séquentiel (jamais deux recreate en vol)', async () => {
    await runAutoUpdates(makeConfig(), undefined, { target: 'all-available' });
    expect(updateInstance).toHaveBeenCalledTimes(2);
    expect(maxInFlight).toBe(1);
  });

  it('onTargets reçoit la liste ciblée AVANT tout recreate, et progress suit les cibles', async () => {
    const seen: Array<{ instanceId: string; instanceName: string }> = [];
    let updatesWhenTargetsSeen = -1;
    const progress: Array<[number, number, string]> = [];
    await runAutoUpdates(makeConfig(), (p, t, n) => progress.push([p, t, n]), {
      target: 'all-available',
      onTargets: (targets) => { seen.push(...targets); updatesWhenTargetsSeen = updateInstance.mock.calls.length; }
    });

    expect(seen).toEqual([{ instanceId: 'i1', instanceName: 'opted-in' }, { instanceId: 'i2', instanceName: 'not-opted' }]);
    expect(updatesWhenTargetsSeen).toBe(0);
    expect(progress).toEqual([[1, 2, 'opted-in'], [2, 2, 'not-opted']]);
  });

  it('ne recrée rien quand le scan ne renvoie aucun update', async () => {
    instances = [instances[2]]; // seulement l'instance à jour
    const res = await runAutoUpdates(makeConfig(), undefined, { target: 'all-available' });
    expect(updateInstance).not.toHaveBeenCalled();
    expect(res).toEqual({ updated: 0, total: 0 });
  });
});

describe('target par défaut (opt-in) — Lot B inchangé', () => {
  it('sans options → master OFF ne fait rien', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: false }));
    expect(updateInstance).not.toHaveBeenCalled();
    expect(res).toEqual({ updated: 0, total: 0 });
  });

  it('master ON → seulement i1 (opt-in avec update) ; i2 non opt-in et i3 à jour intouchées', async () => {
    const res = await runAutoUpdates(makeConfig({ autoUpdate: true }), undefined, { target: 'opt-in' });
    expect(order).toEqual(['i1']);
    expect(res).toEqual({ updated: 1, total: 1 });
  });
});
