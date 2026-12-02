// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Bloc A — Étape A3 : instances générées non-root, DEUX régimes par rôle.
 *
 *  - Tous rôles : user 2000:2000 + cap_drop ALL + cap_add NET_BIND_SERVICE.
 *  - ensureLetsencryptOwnership :
 *      · DISPATCHER (/letsencrypt vide) → inerte, ne touche aucun acme.json, ne
 *        lève jamais (même si un acme.json traîne : le traitement cert est MASTER-only) ;
 *      · MASTER → vérification autoritaire : acme.json doit être 600 + uid 2000,
 *        sinon lève (garde-fou anti-réémission). Absent → OK (1ère émission).
 *
 * NB : le chemin « heureux » MASTER (acme.json déjà 600 + uid 2000) n'est pas
 * testable hors root (chown vers 2000 nécessite root) → vérifié au runtime sur la
 * sous-étape Master dédiée. Ici on couvre le rejet et l'absence.
 *
 * `resolveTraefikImage` (→ prisma) est mocké pour rendre generateDockerCompose testable.
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';
import { mkdtemp, mkdir, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The MASTER "non-conforming acme.json → throws" guard can only be exercised as
// a NON-root user: as root, chown(acme.json, 2000) succeeds, so the file becomes
// conforming and the guard legitimately does not fire. Skip (not fail) when the
// test runner is root (e.g. inside the CI container), with a visible reason.
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
const itIfNonRoot = isRoot ? it.skip : it;

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  resolveTraefikImage: async () => 'traefik:test',
}));

type Gen = typeof import('../src/services/traefik/composeGenerator.js').generateDockerCompose;
type Own = typeof import('../src/services/traefik/composeGenerator.js').ensureLetsencryptOwnership;

let generateDockerCompose: Gen;
let ensureLetsencryptOwnership: Own;

beforeAll(async () => {
  ({ generateDockerCompose, ensureLetsencryptOwnership } = await import('../src/services/traefik/composeGenerator.js'));
});

const base = {
  id: 'd1', name: 'testa3', containerName: 'traefik-testa3', httpPort: 80, httpsPort: 443,
  dashboardPort: null, metricsPort: 23198, dockerEnabled: false, dockerNetwork: null,
  dockerExposedByDefault: false, config: null, entryPoints: [],
};
const dispatcher = { ...base, role: 'DISPATCHER', parentId: 'm1' };
const master = { ...base, id: 'm1', name: 'main', containerName: 'traefik-main', role: 'MASTER', parentId: null };

describe('A3 — compose non-root (user + caps), tous rôles', () => {
  it('dispatcher → user 2000:2000, cap_drop [ALL], cap_add [NET_BIND_SERVICE]', async () => {
    const c = await generateDockerCompose(dispatcher as never, '/cfg', {});
    const s = c.services['traefik-testa3'] as unknown as { user: string; cap_drop: string[]; cap_add: string[] };
    expect(s.user).toBe('2000:2000');
    expect(s.cap_drop).toEqual(['ALL']);
    expect(s.cap_add).toEqual(['NET_BIND_SERVICE']);
  });

  it('master → mêmes user + caps', async () => {
    const c = await generateDockerCompose(master as never, '/cfg', {});
    const s = c.services['traefik-main'] as unknown as { user: string; cap_drop: string[]; cap_add: string[] };
    expect(s.user).toBe('2000:2000');
    expect(s.cap_add).toEqual(['NET_BIND_SERVICE']);
  });
});

describe('A3 — ensureLetsencryptOwnership, régime DISPATCHER (inerte sur acme.json)', () => {
  let dir: string;
  beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'a3-disp-')); });

  it('dossier letsencrypt vide → résout sans erreur, ne crée aucun acme.json', async () => {
    await expect(ensureLetsencryptOwnership(dir, 'DISPATCHER')).resolves.toBeUndefined();
  });

  it('acme.json présent mais rôle DISPATCHER → pas de vérif cert, ne lève pas', async () => {
    const le = join(dir, 'letsencrypt');
    await mkdir(le, { recursive: true });
    await writeFile(join(le, 'acme.json'), '{}');
    await chmod(join(le, 'acme.json'), 0o644); // volontairement "trop ouvert"
    // Régime dispatcher : aucun traitement acme.json → aucune erreur.
    await expect(ensureLetsencryptOwnership(dir, 'DISPATCHER')).resolves.toBeUndefined();
  });
});

describe('A3 — ensureLetsencryptOwnership, régime MASTER (vérif autoritaire)', () => {
  it('MASTER sans acme.json (1ère émission) → résout sans erreur', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'a3-master-empty-'));
    await expect(ensureLetsencryptOwnership(dir, 'MASTER')).resolves.toBeUndefined();
  });

  itIfNonRoot('MASTER avec acme.json non conforme (uid ≠ 2000) → LÈVE (garde-fou réémission)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'a3-master-bad-'));
    const le = join(dir, 'letsencrypt');
    await mkdir(le, { recursive: true });
    await writeFile(join(le, 'acme.json'), '{"account":"x"}');
    // Hors root on ne peut pas chown vers 2000 → la vérif détecte uid ≠ 2000 et lève.
    await expect(ensureLetsencryptOwnership(dir, 'MASTER')).rejects.toThrow(/A3\/NONROOT/);
  });
});
