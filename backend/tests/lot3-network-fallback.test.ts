// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 3 — Commit A : retrait des fallbacks `|| 'traefik_network'` de composeGenerator.
 * `traefik_network` est supprimé en prod → les deux sites doivent cesser de coder
 * ce réseau fantôme en dur.
 *
 *  - Site 1 (compose documentaire / preview, generateDockerCompose sans `networks`)
 *    → dérivé fail-soft vers cd-ctrl-<slug>, jamais un throw (une preview ne casse pas).
 *  - Site 2 (NetworkMode réel, createContainer avec `networks: []`)
 *    → fail-fast : throw explicite plutôt qu'atterrir silencieusement sur le flat.
 *
 * `resolveTraefikImage` (appSettingsService → prisma) est mocké pour rendre
 * composeGenerator testable sans base ni daemon Docker.
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  resolveTraefikImage: async () => 'traefik:test',
}));

type Gen = typeof import('../src/services/traefik/composeGenerator.js').generateDockerCompose;
type Create = typeof import('../src/services/traefik/composeGenerator.js').createContainer;

let generateDockerCompose: Gen;
let createContainer: Create;

beforeAll(async () => {
  ({ generateDockerCompose, createContainer } = await import('../src/services/traefik/composeGenerator.js'));
});

const dispatcher = {
  id: 'd1', name: 'demo', role: 'DISPATCHER', parentId: 'm1',
  containerName: 'traefik-demo', httpPort: 80, httpsPort: 443,
  dashboardPort: null, metricsPort: null, dockerEnabled: false, dockerNetwork: null,
  dockerExposedByDefault: false, config: null, entryPoints: [],
};

describe('Site 1 — compose documentaire (generateDockerCompose)', () => {
  it('sans plan (preview) → dérive cd-ctrl-<slug>, PAS traefik_network', async () => {
    const c = await generateDockerCompose(dispatcher as never, '/cfg', {});
    expect(c.services['traefik-demo'].networks).toEqual(['cd-ctrl-demo']);
    expect(c.services['traefik-demo'].networks).not.toContain('traefik_network');
  });

  it('avec un plan → utilise les réseaux fournis verbatim', async () => {
    const c = await generateDockerCompose(dispatcher as never, '/cfg', {}, ['cd-ctrl-demo', 'cd-ext-netbird']);
    expect(c.services['traefik-demo'].networks).toEqual(['cd-ctrl-demo', 'cd-ext-netbird']);
  });
});

describe('Site 2 — NetworkMode réel (createContainer)', () => {
  it('networks vide → throw fail-fast (aucun fallback traefik_network)', async () => {
    await expect(createContainer(dispatcher as never, '/cfg', {}, [])).rejects.toThrow(/no resolved network/);
  });

  it('networks omis (défaut []) → throw aussi', async () => {
    await expect(createContainer(dispatcher as never, '/cfg', {})).rejects.toThrow(/traefik-demo/);
  });
});
