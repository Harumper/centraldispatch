// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D — comparateur de digests homogène.
 *
 * Bug corrigé : checkContainerUpdate comparait un digest LOCAL (config, ou
 * sous-manifeste d'arch) à un digest REMOTE d'INDEX — deux espaces SHA-256
 * différents, jamais égaux → faux "update available" permanent (boucle
 * d'alertes quotidiennes + recreate qui ne convergent jamais).
 *
 * Le fix compare like-for-like :
 *  - RepoDigest présent  → index local vs index remote ;
 *  - RepoDigest absent (cas prod) → config digest local vs config.digest du
 *    sous-manifeste de PLATEFORME (match strict arch/os) résolu via le tag.
 * Irrésoluble → statut `indeterminate` explicite (jamais un faux booléen).
 *
 * dockerode et axios sont mockés via unstable_mockModule (ESM).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// --- état pilotable par test ---
let containerInspect: Record<string, unknown>;
let imageInspect: Record<string, unknown>;
let headDigest: string | undefined;      // Docker-Content-Digest renvoyé par HEAD (index)
let indexBody: Record<string, unknown>;  // corps GET de l'index (tag)
let subBody: Record<string, unknown>;    // corps GET du sous-manifeste (par digest)
let getShouldThrow: Error | null;

// --- mock dockerode : new Docker() → fakeDocker ---
const fakeDocker = {
  getContainer: (_id: string) => ({ inspect: async () => containerInspect }),
  getImage: (_id: string) => ({ inspect: async () => imageInspect })
};
jest.unstable_mockModule('dockerode', () => ({
  default: jest.fn(() => fakeDocker)
}));

// --- mock axios : route par URL ---
const axiosGet = jest.fn(async (url: string) => {
  if (url.includes('auth.docker.io/token')) return { data: { token: 'faketoken' }, headers: {} };
  if (url.includes('/manifests/')) {
    if (getShouldThrow) throw getShouldThrow;
    const ref = url.split('/manifests/')[1];
    return ref.startsWith('sha256:')
      ? { data: subBody, headers: {} }     // fetch d'un sous-manifeste par digest
      : { data: indexBody, headers: {} };  // fetch de l'index par tag
  }
  throw new Error(`unexpected GET ${url}`);
});
const axiosHead = jest.fn(async (_url: string) => ({
  headers: { 'docker-content-digest': headDigest }
}));
jest.unstable_mockModule('axios', () => ({
  default: { get: axiosGet, head: axiosHead }
}));

const { checkContainerUpdate } = await import('../src/services/containerUpdate/imageDigestService.js');

const CFG_LOCAL = 'sha256:2863dabaa216d5bff3a7a54fc90559d400aa371a8884a1ed9668292f49cebaf4';
const INDEX_REMOTE = 'sha256:e4d98158c01ad752fc1071d4e9573788747230d902cdde00a772516e692d07c9';
const SUB_AMD64 = 'sha256:e5491c6c7073c18a2fa8ae48196630d64894b41d877aca1babe4a3ad98bd5cba';

beforeEach(() => {
  axiosGet.mockClear();
  axiosHead.mockClear();
  getShouldThrow = null;
  headDigest = undefined;
  indexBody = {};
  subBody = {};
  containerInspect = { Config: { Image: 'traefik:v3.7.5' }, Image: 'sha256:localimageid' };
  imageInspect = { Id: CFG_LOCAL, RepoDigests: [], Architecture: 'amd64', Os: 'linux' };
});

describe('Lot D — checkContainerUpdate (comparaison homogène)', () => {
  it('cas 1 — à jour, RepoDigests peuplé (index vs index)', async () => {
    imageInspect.RepoDigests = [`traefik@${INDEX_REMOTE}`];
    headDigest = INDEX_REMOTE;

    const r = await checkContainerUpdate('C1', 'traefik:v3.7.5');

    expect(r.comparison).toBe('index');
    expect(r.status).toBe('up-to-date');
    expect(r.updateAvailable).toBe(false);
    expect(r.localDigest).toBe(INDEX_REMOTE);
    expect(r.remoteDigest).toBe(INDEX_REMOTE);
    expect(axiosHead).toHaveBeenCalledTimes(1); // index résolu par HEAD, pas de GET sous-manifeste
  });

  it('cas 2 — cas prod : SANS RepoDigests, config local == config remote (amd64) → up-to-date', async () => {
    // RepoDigests vide (état prod prouvé). Résolution config-vs-config, plateforme amd64.
    indexBody = {
      mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [
        { platform: { os: 'linux', architecture: 'arm64' }, digest: 'sha256:arm64sub' },
        { platform: { os: 'linux', architecture: 'amd64' }, digest: SUB_AMD64 }
      ]
    };
    subBody = { mediaType: 'application/vnd.oci.image.manifest.v1+json', config: { digest: CFG_LOCAL } };

    const r = await checkContainerUpdate('C1', 'traefik:v3.7.5');

    expect(r.comparison).toBe('config');
    expect(r.status).toBe('up-to-date');       // <-- plus de faux positif : la boucle s'arrête
    expect(r.updateAvailable).toBe(false);
    expect(r.localDigest).toBe(CFG_LOCAL);
    expect(r.remoteDigest).toBe(CFG_LOCAL);
  });

  it('cas 2b — match STRICT de plateforme : ne prend pas le premier sous-manifeste (arm64)', async () => {
    // L'index liste arm64 EN PREMIER avec un config différent ; le local est amd64.
    // Un mauvais match (premier de la liste) donnerait un faux "update-available".
    indexBody = {
      mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [
        { platform: { os: 'linux', architecture: 'arm64' }, digest: 'sha256:arm64sub' },
        { platform: { os: 'linux', architecture: 'amd64' }, digest: SUB_AMD64 }
      ]
    };
    // Le sous-manifeste renvoyé (peu importe le digest demandé ici) porte le config amd64 attendu.
    subBody = { config: { digest: CFG_LOCAL } };

    const r = await checkContainerUpdate('C1', 'traefik:v3.7.5');

    expect(r.status).toBe('up-to-date');
    // le GET du sous-manifeste doit cibler le digest amd64, pas l'arm64
    const subCall = axiosGet.mock.calls.find((c) => String(c[0]).includes('/manifests/sha256:'));
    expect(String(subCall?.[0])).toContain(SUB_AMD64);
    expect(String(subCall?.[0])).not.toContain('arm64sub');
  });

  it('cas 3 — vrai update disponible (config remote != config local)', async () => {
    indexBody = {
      mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [{ platform: { os: 'linux', architecture: 'amd64' }, digest: SUB_AMD64 }]
    };
    subBody = { config: { digest: 'sha256:newconfigdigest0000000000000000000000000000000000000000000000' } };

    const r = await checkContainerUpdate('C1', 'traefik:v3.7.5');

    expect(r.comparison).toBe('config');
    expect(r.status).toBe('update-available');
    expect(r.updateAvailable).toBe(true);
    expect(r.remoteDigest).not.toBe(CFG_LOCAL);
  });

  it('cas 4 — aucune plateforme correspondante dans l’index → indeterminate (pas de faux booléen)', async () => {
    imageInspect.Architecture = 'ppc64le'; // pas d'entrée pour cette arch dans l'index ci-dessous
    indexBody = {
      mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [{ platform: { os: 'linux', architecture: 'amd64' }, digest: SUB_AMD64 }]
    };

    const r = await checkContainerUpdate('C1', 'traefik:v3.7.5');

    expect(r.status).toBe('indeterminate');
    expect(r.updateAvailable).toBe(false);
    expect(r.reason).toContain('no matching platform');
    expect(r.error).toBe(r.reason); // rétro-compat : error renseigné sur indeterminate
  });

  it('cas 4b — tag irrésolvable (404 registre) → indeterminate tracé', async () => {
    getShouldThrow = new Error('Request failed with status code 404');

    const r = await checkContainerUpdate('C1', 'traefik:v3.7.5');

    expect(r.status).toBe('indeterminate');
    expect(r.updateAvailable).toBe(false);
    expect(r.reason).toContain('404');
  });
});
