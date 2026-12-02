// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C — durcissement du moteur de recreate (updateOperations).
 *
 * waitForHealthy remplace le check ~10s "running" :
 *  - RestartPolicy unless-stopped → un conteneur qui crashe REDÉMARRE seul, donc
 *    "running" à l'instant T ne prouve rien.
 *  - SUCCÈS = running ET RestartCount STABLE sur N polls ; ÉCHEC = timeout OU
 *    RestartCount qui augmente (crash-loop) ; dispatcher interne = /ping en plus.
 * Rollback durci : si le restore échoue, logError CRITICAL persistant (pas juste SSE).
 *
 * Toutes les dépendances de updateOperations sont mockées (unstable_mockModule).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// --- état pilotable ---
let states: Array<{ status: string; restartCount: number } | null> = [];
let pollIdx = 0;
let lastState: { status: string; restartCount: number } | null = null;
let pingExit = 0;

const findContainerByName = jest.fn();
const cInspect = jest.fn();
const cStop = jest.fn(async () => {});
const cRename = jest.fn(async () => {});
const cStart = jest.fn(async () => {});
const cRemove = jest.fn(async () => {});
const cExec = jest.fn(async () => ({ start: async () => {}, inspect: async () => ({ Running: false, ExitCode: pingExit }) }));

const fakeDocker = {
  getContainer: (_id: string) => ({ inspect: cInspect, stop: cStop, rename: cRename, start: cStart, remove: cRemove, exec: cExec }),
  pull: (_image: string, cb: (err: Error | null, stream: unknown) => void) => cb(null, {}),
  modem: { followProgress: (_s: unknown, onDone: (e: Error | null, out: unknown[]) => void) => onDone(null, []) }
};

const logError = jest.fn(async () => {});
const deployInstance = jest.fn(async () => ({ success: true }));
const checkContainerUpdate = jest.fn(async () => ({ updateAvailable: true }));

jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    traefikInstance: { findUnique: async () => ({ id: 'i1', name: 'demo', containerName: 'traefik-demo', role: 'DISPATCHER', parentId: 'p1' }) },
    containerUpdateLog: { create: async () => ({}), updateMany: async () => ({}) },
    containerUpdateConfig: { update: async () => ({}) }
  }
}));
jest.unstable_mockModule('../src/services/errorLogService.js', () => ({ logError }));
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({ checkContainerUpdate }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ findContainerByName, TRAEFIK_IMAGE: 'traefik:v3.7.5' }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:v3.7.5' }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { deployInstance } }));

const { waitForHealthy, updateInstanceWithProgress } = await import('../src/services/containerUpdate/updateOperations.js');

const FAST = { timeoutMs: 500, pollMs: 2 };

describe('Lot C — waitForHealthy', () => {
  beforeEach(() => {
    pollIdx = 0; lastState = null; pingExit = 0;
    findContainerByName.mockReset();
    findContainerByName.mockImplementation(async () => {
      lastState = states[Math.min(pollIdx, states.length - 1)] ?? null;
      pollIdx++;
      return lastState ? { Id: 'C1', State: lastState.status } : null;
    });
    cInspect.mockReset();
    cInspect.mockImplementation(async () => ({ RestartCount: lastState?.restartCount ?? 0, State: { Status: lastState?.status ?? 'unknown' } }));
  });

  it('boot lent (running à t≈3 polls, RestartCount stable) → SUCCÈS, pas de faux rollback', async () => {
    states = [null, { status: 'created', restartCount: 0 }, { status: 'running', restartCount: 0 }];
    await expect(waitForHealthy('traefik-demo', { expectPing: false, ...FAST })).resolves.toBe(true);
  });

  it('crash-loop (RestartCount augmente pendant la fenêtre) → ÉCHEC même si "running"', async () => {
    states = [{ status: 'running', restartCount: 0 }, { status: 'running', restartCount: 1 }];
    await expect(waitForHealthy('traefik-demo', { expectPing: false, ...FAST })).resolves.toBe(false);
  });

  it('jamais "running" avant le timeout → ÉCHEC', async () => {
    states = [{ status: 'restarting', restartCount: 0 }];
    await expect(waitForHealthy('traefik-demo', { expectPing: false, timeoutMs: 60, pollMs: 5 })).resolves.toBe(false);
  });

  it('dispatcher interne : running stable + /ping OK → SUCCÈS', async () => {
    states = [{ status: 'running', restartCount: 0 }];
    pingExit = 0;
    await expect(waitForHealthy('traefik-demo', { expectPing: true, ...FAST })).resolves.toBe(true);
    expect(cExec).toHaveBeenCalled(); // /ping bien exercé
  });

  it('dispatcher interne : running mais /ping échoue toujours → ÉCHEC (running ≠ sert)', async () => {
    states = [{ status: 'running', restartCount: 0 }];
    pingExit = 1;
    await expect(waitForHealthy('traefik-demo', { expectPing: true, timeoutMs: 60, pollMs: 5 })).resolves.toBe(false);
  });
});

describe('Lot C — rollback durci', () => {
  beforeEach(() => {
    logError.mockClear();
    cStart.mockReset();
    cRename.mockReset(); cRename.mockResolvedValue(undefined);
    cStop.mockReset(); cStop.mockResolvedValue(undefined);
    cRemove.mockReset(); cRemove.mockResolvedValue(undefined);
    cInspect.mockReset();
    cInspect.mockImplementation(async () => ({ Config: { Image: 'traefik:v3.7.5' }, RestartCount: 0, State: { Status: 'running' } }));
    deployInstance.mockReset();
    // 1er appel = le vrai conteneur ; ensuite null (post-rename / rollback lookups).
    let calls = 0;
    findContainerByName.mockReset();
    findContainerByName.mockImplementation(async () => (++calls === 1 ? { Id: 'C1', State: 'running' } : null));
  });

  it('deploy échoue puis restore échoue → logError CRITICAL persistant (pas juste SSE)', async () => {
    deployInstance.mockRejectedValue(new Error('deploy boom'));
    cStart.mockRejectedValue(new Error('restore boom')); // le restore de l’ancien échoue

    await expect(updateInstanceWithProgress('i1')).rejects.toThrow('Deploy failed');

    const critical = logError.mock.calls.find(
      ([arg]) => (arg as { severity?: string; operation?: string })?.severity === 'CRITICAL'
        && (arg as { operation?: string })?.operation === 'rollback'
    );
    expect(critical).toBeDefined();
  });
});
