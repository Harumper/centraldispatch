// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * B4 — recreate action (same image, current config), distinct from Update:
 *  - no digest pre-flight, NO pull; the image must already be local (checked BEFORE any downtime);
 *  - config regenerated BEFORE the old container is stopped (minimal gap = the swap itself);
 *  - rollback-protected swap shared with Update: new container verified, old one dropped on
 *    success, restored on failure (the instance is never left down);
 *  - worker mode 'recreate' routes the job to it.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

let running = true;
const findContainerByName = jest.fn();
const cInspect = jest.fn(async () => ({ RestartCount: 0, State: { Status: 'running' }, Config: { Image: 'traefik:v3.7.5' } }));
const cStop = jest.fn(async () => {});
const cRename = jest.fn(async () => {});
const cStart = jest.fn(async () => {});
const cRemove = jest.fn(async () => {});
const imageInspect = jest.fn(async () => ({ Id: 'sha256:img' }));
const pull = jest.fn((_image: string, cb: (err: Error | null, stream: unknown) => void) => cb(null, {}));
const fakeDocker = {
  getContainer: (_id: string) => ({ inspect: cInspect, stop: cStop, rename: cRename, start: cStart, remove: cRemove, exec: async () => ({ start: async () => {}, inspect: async () => ({ Running: false, ExitCode: 0 }) }) }),
  getImage: (_name: string) => ({ inspect: imageInspect }),
  pull,
  modem: { followProgress: (_s: unknown, onDone: (e: Error | null, out: unknown[]) => void) => onDone(null, []) },
};
const logError = jest.fn(async () => {});
const deployInstance = jest.fn(async () => ({ success: true }));
const generateConfig = jest.fn(async () => ({}));
const checkContainerUpdate = jest.fn(async () => ({ updateAvailable: false }));
const order: string[] = [];
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  traefikInstance: { findUnique: async () => ({ id: 'i1', name: 'master', containerName: 'traefik-master', role: 'MASTER', parentId: null }) },
  containerUpdateLog: { create: async () => ({}), updateMany: async () => ({}) },
  containerUpdateConfig: { update: async () => ({}) },
} }));
jest.unstable_mockModule('../src/services/errorLogService.js', () => ({ logError }));
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({ checkContainerUpdate }));
jest.unstable_mockModule('../src/services/containerUpdate/scheduledCheck.js', () => ({ resolveTargetImageOrNull: async () => 'traefik:v3.7.5' }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ findContainerByName, TRAEFIK_IMAGE: 'traefik:v3.7.5' }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:v3.7.5' }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { deployInstance, generateConfig } }));

const ops = await import('../src/services/containerUpdate/updateOperations.js');
const { startUpdateJob } = await import('../src/services/containerUpdate/updateWorker.js');
process.env.UPDATE_VERIFY_TIMEOUT_MS = '500';

beforeEach(() => {
  running = true; order.length = 0;
  [cStop, cRename, cStart, cRemove, imageInspect, pull, logError, deployInstance, generateConfig, checkContainerUpdate].forEach(m => m.mockClear());
  findContainerByName.mockReset();
  // The container exists under its name (and still under the -rollback name after the rename)
  findContainerByName.mockImplementation(async (name: string) => (name.endsWith('-rollback') ? { Id: 'OLD', State: 'exited' } : { Id: 'C1', State: running ? 'running' : 'exited' }));
  cStop.mockImplementation(async () => { order.push('stop'); });
  generateConfig.mockImplementation(async () => { order.push('generateConfig'); return {}; });
  deployInstance.mockImplementation(async () => { order.push('deploy'); return { success: true }; });
  imageInspect.mockImplementation(async () => { order.push('imageInspect'); return { Id: 'sha256:img' }; });
});

describe('recreateInstanceWithProgress', () => {
  it('no pull, no digest pre-flight; config regenerated and local image checked BEFORE stop; swap then rollback container dropped; completes', async () => {
    const events: string[] = [];
    // waitForHealthy polls every 2 s by default: speed it up through the env timeout + a fast poll is internal, so cap the test wait
    const res = await ops.recreateInstanceWithProgress('i1', (step, status, msg) => { events.push(`${step}:${status}:${msg}`); });
    expect(res).toEqual({ success: true });
    expect(pull).not.toHaveBeenCalled();
    expect(checkContainerUpdate).not.toHaveBeenCalled();
    expect(order.indexOf('imageInspect')).toBeLessThan(order.indexOf('stop'));
    expect(order.indexOf('generateConfig')).toBeLessThan(order.indexOf('stop'));
    expect(order.indexOf('stop')).toBeLessThan(order.indexOf('deploy'));
    expect(cRename).toHaveBeenCalledWith({ name: 'traefik-master-rollback' });
    expect(deployInstance).toHaveBeenCalledWith('i1');
    expect(cRemove).toHaveBeenCalled(); // the preserved -rollback container is dropped on success
    expect(events.some(e => e.startsWith('pulling:done:Current image kept'))).toBe(true);
    expect(events.at(-1)).toMatch(/^complete:done:Instance master recreated/);
  }, 20_000);

  it('image missing locally → fails BEFORE any downtime (no stop, no rename), tells to run Update', async () => {
    imageInspect.mockImplementation(async () => { throw new Error('no such image'); });
    await expect(ops.recreateInstanceWithProgress('i1')).rejects.toThrow(/not present locally .* run Update/);
    expect(cStop).not.toHaveBeenCalled();
    expect(cRename).not.toHaveBeenCalled();
    expect(deployInstance).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalled();
  });

  it('deploy failure → the preserved container is restored (rename back + start), error surfaced', async () => {
    deployInstance.mockImplementation(async () => { throw new Error('bind: address already in use'); });
    const events: string[] = [];
    await expect(ops.recreateInstanceWithProgress('i1', (step, status, msg) => { events.push(`${step}:${status}:${msg}`); })).rejects.toThrow(/Deploy failed/);
    expect(cRename).toHaveBeenCalledWith({ name: 'traefik-master-rollback' });
    expect(cRename).toHaveBeenCalledWith({ name: 'traefik-master' }); // restored under its real name
    expect(cStart).toHaveBeenCalled();
    expect(events.some(e => e.startsWith('rollback:done:Previous container restored'))).toBe(true);
  }, 20_000);
});

describe('worker mode', () => {
  it("startUpdateJob(..., 'recreate') announces a Recreate job", () => {
    const r = startUpdateJob('i-recreate', 'master', 'recreate');
    expect(r.jobId).toBeTruthy();
    expect(r.message).toMatch(/^Recreate started/);
  });
});
