// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Finding 2 — the scan and the update pre-flight compared the running image
 * against ITS OWN tag, so after a global image change (AppSettings.traefikImage
 * v3.7.5 → v3.7.13) they answered "up to date" forever. Both now compare against
 * the resolved target (resolveTraefikImage), through the unchanged Lot D
 * comparator; a settings read failure falls back to the running tag.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

let target = 'traefik:v3.7.13';
let resolveFails = false;
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  resolveTraefikImage: async () => { if (resolveFails) throw new Error('settings unavailable'); return target; },
  getSettings: async () => ({}),
}));

// Lot D comparator mocked by TAG REFERENCE: the running tag is up to date with
// itself, the new tag is an update. Records every reference it was asked about.
const compared: string[] = [];
jest.unstable_mockModule('../src/services/containerUpdate/imageDigestService.js', () => ({
  checkContainerUpdate: async (_id: string, ref: string) => {
    compared.push(ref);
    const available = ref !== 'traefik:v3.7.5';
    return { updateAvailable: available, status: available ? 'update-available' : 'up-to-date', reason: null, localDigest: 'sha256:l', remoteDigest: available ? 'sha256:new' : 'sha256:l', comparison: 'index', error: null };
  },
}));

const instances = [{ id: 'i1', name: 'edge', containerName: 'traefik-edge', status: 'RUNNING', autoUpdate: true, role: 'DISPATCHER', parentId: null }];
const pulled: string[] = [];
const stopped: string[] = [];
const fakeDocker = {
  getContainer: (id: string) => ({
    inspect: async () => ({ Config: { Image: 'traefik:v3.7.5' }, Image: 'sha256:localid', State: { Running: true } }),
    stop: async () => { stopped.push(id); },
    rename: async () => {},
  }),
  // dockerode callback style: fail the pull so the update aborts BEFORE touching the container
  pull: (image: string, cb: (err: Error | null) => void) => { pulled.push(image); cb(new Error('pull disabled in test')); },
  modem: { followProgress: () => {} },
  getImage: () => ({ inspect: async () => ({}) }),
};
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: fakeDocker,
  findContainerByName: async () => ({ Id: 'C1', Image: 'traefik:v3.7.5', State: 'running', Names: ['/traefik-edge'] }),
  TRAEFIK_IMAGE: 'traefik:v3.7.5', CONFIG_BASE_PATH: '/app/traefik-instances', HOST_CONFIG_PATH: '/data', HOST_CERTS_PATH: '/certs',
}));
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    traefikInstance: { findMany: async () => instances, findUnique: async () => instances[0] },
    containerUpdateLog: { create: async () => ({}), findFirst: async () => null, updateMany: async () => ({}) },
    containerUpdateConfig: { update: async () => ({}) },
  },
}));
jest.unstable_mockModule('../src/services/notificationService.js', () => ({ notifyContainerUpdateAvailable: async () => {}, notifyContainerUpdated: async () => {} }));
jest.unstable_mockModule('../src/services/errorLogService.js', () => ({ logError: async () => {} }));

const { scanForUpdates } = await import('../src/services/containerUpdate/scheduledCheck.js');
const { updateInstanceWithProgress } = await import('../src/services/containerUpdate/updateOperations.js');
const cfg = { enabled: true, autoUpdate: false, notifyOnAvailable: false, notifyOnUpdate: false, notifyOnFailure: false, maintenanceWindowEnabled: false } as never;

beforeEach(() => { compared.length = 0; pulled.length = 0; stopped.length = 0; resolveFails = false; target = 'traefik:v3.7.13'; });

describe('scan', () => {
  it('global image changed → compares against the target tag and reports the update (was "up to date")', async () => {
    const res = await scanForUpdates(cfg);
    expect(compared).toEqual(['traefik:v3.7.13']);
    expect(res.updates.map(u => u.instanceId)).toEqual(['i1']);
  });
  it('target == running tag → compares against it, genuinely up to date', async () => {
    target = 'traefik:v3.7.5';
    const res = await scanForUpdates(cfg);
    expect(compared).toEqual(['traefik:v3.7.5']);
    expect(res.updates).toEqual([]);
  });
  it('settings unreadable → falls back to the running tag with a warning, scan survives', async () => {
    resolveFails = true;
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await scanForUpdates(cfg);
    expect(compared).toEqual(['traefik:v3.7.5']);
    expect(res.checked).toBe(1);
    expect(warn.mock.calls.some(c => String(c[0]).includes('Could not resolve the target image'))).toBe(true);
    warn.mockRestore();
  });
});

describe('update pre-flight', () => {
  it('global image changed → pre-flight sees the update and pulls the TARGET (never "already up to date")', async () => {
    const steps: string[] = [];
    await expect(updateInstanceWithProgress('i1', (step, status, msg) => steps.push(`${step}:${status}:${msg}`))).rejects.toThrow(/pull disabled/);
    expect(compared).toEqual(['traefik:v3.7.13']);
    expect(steps.some(s => s.includes('Already up to date'))).toBe(false);
    expect(pulled).toEqual(['traefik:v3.7.13']);
    expect(stopped).toEqual([]); // pull failed before any stop: instance untouched
  });
  it('target == running tag and up to date → completes without pulling or stopping anything', async () => {
    target = 'traefik:v3.7.5';
    const steps: string[] = [];
    const res = await updateInstanceWithProgress('i1', (step, status, msg) => steps.push(`${step}:${status}:${msg}`));
    expect(res).toEqual({ success: true });
    expect(compared).toEqual(['traefik:v3.7.5']);
    expect(steps.at(-1)).toContain('Already up to date — traefik:v3.7.5');
    expect(pulled).toEqual([]);
    expect(stopped).toEqual([]);
  });
});
