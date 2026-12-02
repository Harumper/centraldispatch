// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Bloc A — Étape A1 : retrait du socket Docker des instances générées (EXP-01).
 *
 *  - A1.1/A1.2 : aucun volume/bind généré ne monte /var/run/docker.sock.
 *  - A1.3 (invariant anti-régression UI) : une instance générée n'active JAMAIS
 *    providers.docker, quel que soit le toggle dockerEnabled.
 *
 * NON couvert ici (A2/A3 non appliqués) : réseau (toujours traefik_network) et
 * user/permissions — vérifiés à leurs étapes respectives.
 *
 * `resolveTraefikImage` (appSettingsService → prisma) est mocké pour que
 * generateDockerCompose soit testable sans base.
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  resolveTraefikImage: async () => 'traefik:test',
}));

type Gen = typeof import('../src/services/traefik/composeGenerator.js').generateDockerCompose;
type Static = typeof import('../src/services/traefik/staticConfigGenerator.js').generateStaticConfig;

let generateDockerCompose: Gen;
let generateStaticConfig: Static;

beforeAll(async () => {
  ({ generateDockerCompose } = await import('../src/services/traefik/composeGenerator.js'));
  ({ generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js'));
});

const dispatcher = {
  id: 'd1', name: 'testa1', role: 'DISPATCHER', parentId: 'm1',
  containerName: 'traefik-testa1', httpPort: 80, httpsPort: 443,
  dashboardPort: null, metricsPort: 23199, dockerEnabled: true, dockerNetwork: null,
  dockerExposedByDefault: false, config: null, entryPoints: [],
};

describe('A1 — socket Docker retiré du compose généré', () => {
  it('les volumes ne montent aucun docker.sock (dispatcher)', async () => {
    const c = await generateDockerCompose(dispatcher as never, '/cfg', {});
    const vols = c.services['traefik-testa1'].volumes;
    expect(vols.some(v => v.includes('docker.sock'))).toBe(false);
  });

  it('les autres montages restent intacts (traefik.yml, dynamic.yml, letsencrypt) — /certs réservé au Master (C4, lot 2)', async () => {
    const c = await generateDockerCompose(dispatcher as never, '/cfg', {});
    const vols = c.services['traefik-testa1'].volumes.join('\n');
    expect(vols).toContain('/etc/traefik/traefik.yml:ro');
    expect(vols).toContain('/etc/traefik/dynamic.yml:ro');
    expect(vols).toContain(':/letsencrypt');
    expect(vols).not.toContain(':/certs');
  });

  it('un Master généré ne monte pas non plus le socket', async () => {
    const master = { ...dispatcher, id: 'm1', name: 'master', role: 'MASTER', parentId: null, containerName: 'traefik-master' };
    const c = await generateDockerCompose(master as never, '/cfg', {});
    const vols = c.services['traefik-master'].volumes;
    expect(vols.some(v => v.includes('docker.sock'))).toBe(false);
  });
});

describe('A1.3 — providers.docker JAMAIS activé (anti-régression UI)', () => {
  it('dockerEnabled:true → providers.docker undefined', () => {
    const cfg = generateStaticConfig(dispatcher as never, null) as { providers: { docker?: unknown; file?: unknown } };
    expect(cfg.providers.docker).toBeUndefined();
    expect(cfg.providers.file).toBeDefined(); // sanity: file provider toujours là
  });

  it('dockerEnabled:false → providers.docker undefined', () => {
    const cfg = generateStaticConfig({ ...dispatcher, dockerEnabled: false } as never, null) as { providers: { docker?: unknown } };
    expect(cfg.providers.docker).toBeUndefined();
  });

  it('dockerEnabled + dockerNetwork → toujours pas de providers.docker', () => {
    const cfg = generateStaticConfig({ ...dispatcher, dockerEnabled: true, dockerNetwork: 'some-net' } as never, null) as { providers: { docker?: unknown } };
    expect(cfg.providers.docker).toBeUndefined();
  });
});
