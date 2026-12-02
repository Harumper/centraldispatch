// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Config preview must be PURE: it used to call generateConfig, which writes
 * traefik.yml / dynamic files to disk and bumps TraefikConfig.version (Traefik
 * hot-reloads) — under no permission at all, so a VIEWER mutated the instance.
 * Now: buildConfigs (no disk, no DB write) behind traefik:read; the real
 * generateConfig still persists.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const writes: string[] = [];
jest.unstable_mockModule('fs/promises', () => ({
  default: { mkdir: async () => undefined, writeFile: async (p: string) => { writes.push(p); }, rm: async () => undefined, readFile: async () => { throw new Error('ENOENT'); }, access: async () => undefined, chown: async () => undefined, chmod: async () => undefined, stat: async () => ({ mode: 0o600, uid: 2000 }) },
}));
const instance = {
  id: 'i1', name: 'edge', containerName: 'traefik-edge', role: 'DISPATCHER', parentId: null, httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: null,
  dockerEnabled: false, dockerNetwork: null, dockerExposedByDefault: false, customConfig: null, domains: [], children: [], config: { version: 3 }, entryPoints: [],
};
const configUpdate = jest.fn(async () => ({}));
const fakePrisma = {
  traefikInstance: { findUnique: async () => instance },
  appSettings: { findUnique: async () => null },
  dnsCredential: { findUnique: async () => null },
  traefikConfig: { update: configUpdate },
  middlewarePreset: { findMany: async () => [] },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => ({})) }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: {}, connectContainerToNetwork: async () => {}, ensureControlNetwork: async () => {}, findContainerByName: async () => null,
  listNetworkContainerNames: async () => [],
  disconnectContainerFromNetwork: async () => {},
  removeNetworkIfExists: async () => {}, controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, LEGACY_FLAT_NETWORK: 'traefik_network',
  CONFIG_BASE_PATH: '/app/traefik-instances', HOST_CONFIG_PATH: '/data', HOST_CERTS_PATH: '/certs', TRAEFIK_IMAGE: 'traefik:test',
}));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test', getSettings: async () => ({}) }));
jest.unstable_mockModule('../src/services/dns/localZoneMarker.js', () => ({ localZoneNames: async () => new Set<string>(), withLocalZone: (d: unknown) => d }));
const permissions: string[] = [];
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: (perm: string) => (_req: unknown, _res: unknown, next: () => void) => { permissions.push(perm); next(); },
  accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE', scoped: false }),
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: {}, AuditCategory: {} }));

const configRoutes = (await import('../src/routes/traefik/config.js')).default;
const traefikService = (await import('../src/services/traefikService.js')).default;
const app = express();
app.use('/traefik', configRoutes);

beforeEach(() => { writes.length = 0; configUpdate.mockClear(); permissions.length = 0; });

describe('GET /instances/:id/config-preview', () => {
  it('is gated by traefik:read and writes NOTHING (no file, no version bump)', async () => {
    const res = await request(app).get('/traefik/instances/i1/config-preview').expect(200);
    expect(typeof res.body.staticConfig).toBe('string');
    expect(res.body.dynamicConfig).toContain('http:');
    expect(res.body.dockerCompose).toContain('traefik-edge');
    expect(permissions).toContain('traefik:read');
    expect(writes).toHaveLength(0);
    expect(configUpdate).not.toHaveBeenCalled();
  });
});

describe('generateConfig (the real apply path)', () => {
  it('still writes the files and bumps the version', async () => {
    await traefikService.generateConfig('i1');
    expect(writes.some(p => p.endsWith('/traefik-edge/traefik.yml'))).toBe(true);
    expect(writes.some(p => p.endsWith('/traefik-edge/dynamic.yml'))).toBe(true);
    expect(configUpdate).toHaveBeenCalledTimes(1);
  });
});
