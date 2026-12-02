// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Job "update all" : cible transmise au moteur, liste des instances exposée au
 * polling, audit CONTAINER_UPDATE_ALL écrit AVANT le premier recreate (avec la
 * liste), pas d'audit pour la cible opt-in, un seul run à la fois quelle que soit
 * la cible. Le moteur (runAutoUpdates) et l'audit sont mockés.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Opts = { target?: string; onTargets?: (t: Array<{ instanceId: string; instanceName: string }>) => void | Promise<void> };
let release: () => void = () => {};
const runAutoUpdates = jest.fn(async (onProgress?: (p: number, t: number, n: string) => void, options?: Opts) => {
  await options?.onTargets?.([{ instanceId: 'i1', instanceName: 'beta' }, { instanceId: 'i2', instanceName: 'alpha' }]);
  onProgress?.(1, 2, 'beta');
  await new Promise<void>((r) => { release = r; });
  return { updated: 2, total: 2 };
});
jest.unstable_mockModule('../src/services/containerUpdateService.js', () => ({ runAutoUpdates }));

const logAudit = jest.fn(async (_p: Record<string, unknown>) => {});
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit,
  AuditAction: { UPDATE: 'UPDATE' },
  AuditCategory: { TRAEFIK: 'TRAEFIK' }
}));

const { startAutoUpdatesJob, getAutoUpdatesJob } = await import('../src/services/containerUpdate/autoUpdateJob.js');
const { RunAutoUpdatesSchema } = await import('../src/schemas/containerUpdates.js');

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { runAutoUpdates.mockClear(); logAudit.mockClear(); });

describe('startAutoUpdatesJob target all-available', () => {
  it('passe la cible au moteur, expose les instances ciblées et audite CONTAINER_UPDATE_ALL avant la fin', async () => {
    const { jobId, alreadyRunning } = startAutoUpdatesJob({ target: 'all-available', userId: 'u1' });
    expect(alreadyRunning).toBe(false);
    await tick();

    const job = getAutoUpdatesJob(jobId)!;
    expect(job.status).toBe('running');
    expect(job.target).toBe('all-available');
    expect(job.targets).toEqual(['beta', 'alpha']);
    expect(job.current).toBe('beta');
    expect(runAutoUpdates.mock.calls[0][1]?.target).toBe('all-available');

    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit.mock.calls[0][0]).toMatchObject({
      action: 'UPDATE', category: 'TRAEFIK', resourceType: 'CONTAINER_UPDATE_ALL', resourceId: jobId,
      resourceName: 'beta, alpha', userId: 'u1',
      newState: { target: 'all-available', instances: [{ instanceId: 'i1', instanceName: 'beta' }, { instanceId: 'i2', instanceName: 'alpha' }] }
    });

    // Un second déclenchement (quelle que soit la cible) rejoint le run en cours.
    expect(startAutoUpdatesJob({ target: 'opt-in' })).toEqual({ jobId, alreadyRunning: true });
    expect(runAutoUpdates).toHaveBeenCalledTimes(1);

    release(); await tick();
    expect(getAutoUpdatesJob(jobId)).toMatchObject({ status: 'done', updated: 2, total: 2, current: null });
  });

  it('cible opt-in (défaut) → pas d’audit CONTAINER_UPDATE_ALL', async () => {
    const { jobId } = startAutoUpdatesJob();
    await tick();
    expect(getAutoUpdatesJob(jobId)?.target).toBe('opt-in');
    expect(runAutoUpdates.mock.calls[0][1]?.target).toBe('opt-in');
    expect(logAudit).not.toHaveBeenCalled();
    release(); await tick();
  });
});

describe('RunAutoUpdatesSchema', () => {
  it('body vide → opt-in (appel historique inchangé)', () => {
    expect(RunAutoUpdatesSchema.parse({})).toEqual({ target: 'opt-in' });
  });
  it('accepte all-available, refuse une cible inconnue et une clé en trop', () => {
    expect(RunAutoUpdatesSchema.parse({ target: 'all-available' })).toEqual({ target: 'all-available' });
    expect(RunAutoUpdatesSchema.safeParse({ target: 'everything' }).success).toBe(false);
    expect(RunAutoUpdatesSchema.safeParse({ target: 'opt-in', force: true }).success).toBe(false);
  });
});
