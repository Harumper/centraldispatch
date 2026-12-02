// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup V1 — Traefik version: up-to-date pinned default + compatibility bound.
 *  - default v3.7.13 (tested, not "latest"), used when neither the setting nor TRAEFIK_IMAGE is set;
 *  - supported range v3.3.0..<v4 (dnsChallenge.propagation.delayBeforeChecks appears in v3.3,
 *    Traefik migration guide "v3.2 to v3.3"; v3-only syntax above);
 *  - the picker lists only that range (no v2.x / prerelease / latest / v4), across Hub pages;
 *  - the settings schema refuses an out-of-range official tag, accepts a custom mirror;
 *  - an explicit setting wins over the default (existing instances follow the normal update flow).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

delete process.env.TRAEFIK_IMAGE;
let storedImage: string | null = null;
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: { appSettings: { findUnique: async () => ({ id: 'default', traefikImage: storedImage }), upsert: async () => ({ id: 'default', traefikImage: storedImage }) } },
}));

const policy = await import('../src/services/traefik/traefikVersionPolicy.js');
const { TRAEFIK_IMAGE } = await import('../src/services/traefik/dockerClient.js');
const settingsSvc = await import('../src/services/appSettingsService.js');
const { UpdateAppSettingsSchema } = await import('../src/schemas/settings.js');
const { getTraefikVersions } = await import('../src/services/traefikVersionsService.js');
const versionsRouter = (await import('../src/routes/traefik/versions.js')).default;
const app = express(); app.use('/t', versionsRouter);

describe('default image', () => {
  it('is the pinned, tested v3.7.13 — never latest', async () => {
    expect(policy.DEFAULT_TRAEFIK_IMAGE).toBe('traefik:v3.7.13');
    expect(TRAEFIK_IMAGE).toBe('traefik:v3.7.13');
    storedImage = null; await settingsSvc.refreshSettings();
    expect(await settingsSvc.resolveTraefikImage()).toBe('traefik:v3.7.13');
  });
  it('an explicit setting still wins (a pinned older supported version stays as chosen)', async () => {
    storedImage = 'traefik:v3.6.25'; await settingsSvc.refreshSettings();
    expect(await settingsSvc.resolveTraefikImage()).toBe('traefik:v3.6.25');
  });
  it('GET /traefik-image-policy exposes the range and the default without any network call', async () => {
    expect((await request(app).get('/t/traefik-image-policy').expect(200)).body).toEqual({ defaultImage: 'traefik:v3.7.13', builtInDefault: 'traefik:v3.7.13', minVersion: 'v3.3.0', belowMajor: 4 });
  });
});

describe('classification', () => {
  it.each([
    ['traefik:v3.7.13', 'supported'], ['traefik:3.3.0', 'supported'], ['docker.io/library/traefik:v3.4.5', 'supported'],
    ['traefik:v3.2.5', 'outOfRange'], ['traefik:v2.11.57', 'outOfRange'], ['traefik:v4.0.0', 'outOfRange'],
    ['traefik:latest', 'outOfRange'], ['traefik', 'outOfRange'], ['traefik:v3.7.13-rc1', 'outOfRange'], ['traefik:v3.7', 'outOfRange'],
    ['registry.corp.example/mirror/traefik:v3.7.13', 'custom'], ['registry.corp.example:5000/traefik:v2.11.0', 'custom'],
  ])('%s → %s', (ref, verdict) => { expect(policy.classifyTraefikImage(ref)).toBe(verdict); });
});

describe('settings schema', () => {
  const parse = (traefikImage: unknown) => UpdateAppSettingsSchema.safeParse({ traefikImage });
  it('accepts a supported tag, a custom mirror, or null (back to the default)', () => {
    expect(parse('traefik:v3.7.13').success).toBe(true);
    expect(parse('registry.corp.example/mirror/traefik:v3.7.13').success).toBe(true);
    expect(parse(null).success).toBe(true);
  });
  it.each(['traefik:v2.11.57', 'traefik:v4.0.0', 'traefik:latest', 'traefik'])('refuses %s with a clear message', (ref) => {
    const r = parse(ref);
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/unsupported Traefik version: use a stable tag from v3\.3\.0 to < v4/);
  });
});

describe('version picker', () => {
  const pages: Record<string, { results: Array<{ name: string }>; next: string | null }> = {
    first: { results: ['v3.7.13', '3.7.13', 'v3.7.13-rc1', 'latest', 'v2.11.57', 'v3.2.5'].map((name) => ({ name })), next: 'https://hub.docker.com/page2' },
    second: { results: ['v3.3.0', 'v4.0.0', 'v3.5.4'].map((name) => ({ name })), next: null },
  };
  const urls: string[] = [];
  beforeEach(() => {
    urls.length = 0;
    global.fetch = jest.fn(async (url: string | URL) => {
      urls.push(String(url));
      return { ok: true, json: async () => (String(url).includes('page2') ? pages.second : pages.first) } as Response;
    }) as unknown as typeof fetch;
  });
  it('lists only v3.3.0..<v4 stable tags, newest first, one per version, following the pages', async () => {
    const versions = await getTraefikVersions(1);
    expect(versions.map((v) => v.image)).toEqual(['traefik:v3.7.13', 'traefik:v3.5.4', 'traefik:v3.3.0']);
    expect(urls[0]).toContain('name=v3.');
    expect(urls).toHaveLength(2);
  });
});
