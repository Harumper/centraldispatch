// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The guarded switch of the Master's TLS source — ONE implementation for the CLI (cli/certsMaster.ts)
 * and the UI (lot UI-2b, an API-run job): the same guards, the same refusal texts.
 *  - enable → CD_FILES: refused unless the preflight passes (issuer on, perimeter covered, lot C1: not
 *    Let's Encrypt staging where production is expected) and the cert-manager beats (lot CM);
 *  - disable → TRAEFIK_ACME: refused while Master HA is configured or an edge exists (lot C4); the
 *    rollback keeps CD's files served until the recreated Master runs its resolvers (lot C1).
 */
import prisma from '../../../config/database.js';
import traefikService from '../../traefikService.js';
import { findContainerByName } from '../../traefik/dockerClient.js';
import { masterFilesPreflight, type Preflight } from './preflight.js';
import { ensureAcmeChannel } from './acmeChannel.js';
import { engineLocal } from '../../certManager/role.js';
import { certManagerState, enqueueCertJob, waitForJob } from '../../certManager/certJobs.js';
import { refreshSettings } from '../../appSettingsService.js';

export type Emit = (line: string) => void;
export interface SwitchRefusal { code: 'STAGING_REFUSED' | 'PREFLIGHT_FAILED' | 'CERT_MANAGER_DOWN' | 'HA_ACTIVE' | 'ALREADY'; refused: string; preflight?: Preflight }

export const PREFLIGHT_REFUSED = 'preflight failed — import and/or issue-missing first, with the issuer on';
export const CERT_MANAGER_SILENT = 'the cert-manager (cd-certs) is not beating: nothing would write tls.yml nor renew — check docker logs cd-certs';

/** Lot CM: tls.yml and /certs written by the cert-manager NOW (a SYNC_TLS job, waited for); in-process with a local engine. */
async function syncTlsNow(requestedBy: string): Promise<void> {
  if (engineLocal()) return; // generateConfig writes them in-process
  await waitForJob((await enqueueCertJob('SYNC_TLS', {}, requestedBy)).id, 120_000);
}

const masters = () => prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { id: true, name: true, containerName: true } });
const currentSource = async () => (await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } }))?.masterTlsSource ?? 'TRAEFIK_ACME';

/**
 * Lot C4 — `disable` with Master HA on would remove tls.yml and the key copies while the replicas
 * (no resolver: stateless) still serve, and the Master's recreate could not take the host ports the
 * edge holds — a total HTTPS outage, not self-healed. Refused while HA is configured (replicas ≥ 2)
 * or an edge container still exists: `masterHa disable` first. (`<master>-edge`: the ee/masterHa name.)
 */
export async function haBlocksDisable(): Promise<string | null> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterReplicas: true } });
  if ((s?.masterReplicas ?? 1) >= 2) return `Master HA is on (${s!.masterReplicas} replicas): run \`masterHa disable\` first`;
  for (const m of await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { containerName: true } })) {
    if (await findContainerByName(`${m.containerName}-edge`).catch(() => null)) return `an HA edge (${m.containerName}-edge) still holds the public ports: run \`masterHa disable\` first`;
  }
  return null;
}

/** Why `enable` is refused now, or null. `ALREADY` only when asked (the CLI re-applies silently). */
export async function enableRefusal(o: { refuseIfAlready?: boolean } = {}): Promise<SwitchRefusal | null> {
  if (o.refuseIfAlready && (await currentSource()) === 'CD_FILES') return { code: 'ALREADY', refused: 'the Master already serves CD\'s certificates (CD_FILES)' };
  const p = await masterFilesPreflight();
  if (p.directoryRefused) return { code: 'STAGING_REFUSED', refused: p.directoryRefused, preflight: p };
  if (!p.ok) return { code: 'PREFLIGHT_FAILED', refused: PREFLIGHT_REFUSED, preflight: p };
  if (!engineLocal() && !(await certManagerState()).alive) return { code: 'CERT_MANAGER_DOWN', refused: CERT_MANAGER_SILENT };
  return null;
}

export async function disableRefusal(o: { refuseIfAlready?: boolean } = {}): Promise<SwitchRefusal | null> {
  if (o.refuseIfAlready && (await currentSource()) === 'TRAEFIK_ACME') return { code: 'ALREADY', refused: 'the Master already issues its own certificates (TRAEFIK_ACME)' };
  const ha = await haBlocksDisable(); // lot C4
  return ha ? { code: 'HA_ACTIVE', refused: ha } : null;
}

async function recreate(m: { id: string; name: string }, emit: Emit) {
  const { recreateInstanceWithProgress } = await import('../../containerUpdate/updateOperations.js');
  await recreateInstanceWithProgress(m.id, (step, status, message) => emit(`${m.name} ${step} ${status}: ${message}`));
}

/** Lot B+C — the TLS source written: this process's settings cache follows at once (another process reads it fresh: driftCompute). */
async function setSource(masterTlsSource: 'CD_FILES' | 'TRAEFIK_ACME'): Promise<void> {
  await prisma.appSettings.update({ where: { id: 'default' }, data: { masterTlsSource } });
  await refreshSettings().catch((e) => console.error('[certs-master] settings cache not refreshed:', (e as Error).message));
}

/** Lot B — a Master that should have been recreated but has no container: never a silent success. */
export class MasterNotDeployedError extends Error {}

/**
 * → CD_FILES: tls.yml in place BEFORE the routers lose their resolver; the Master is then recreated to
 * apply the static change (resolvers, credentials, /letsencrypt gone). Lot B: always — the CLI too —
 * unless explicitly not (`recreate: false`: said as NOT recreated); a Master without a container is an
 * error (its config IS regenerated: deploy it), not « done ».
 */
export async function enableMaster(o: { recreate: boolean; emit: Emit; requestedBy: string }): Promise<{ recreated: string[] }> {
  await setSource('CD_FILES');
  await syncTlsNow(o.requestedBy);
  const recreated: string[] = []; const missing: string[] = [];
  for (const m of await masters()) {
    await ensureAcmeChannel(m);
    await traefikService.generateConfig(m.id); // tls.yml first, then generated.yml (routers), then traefik.yml
    if (!o.recreate) { o.emit(`${m.name}: config regenerated (CD_FILES) — NOT recreated (asked): the running Master keeps its old static config until it is recreated`); continue; }
    if (!(await findContainerByName(m.containerName))) { missing.push(`${m.name} (${m.containerName})`); continue; }
    await recreate(m, o.emit); recreated.push(m.name); o.emit(`${m.name}: recreated on CD_FILES`);
  }
  if (missing.length) throw new MasterNotDeployedError(`config regenerated for CD_FILES, but no container to recreate for: ${missing.join(', ')} — deploy it to apply`);
  return { recreated };
}

/**
 * Lot C1 — rollback without a certificate gap: the settings go back to TRAEFIK_ACME (static config
 * with its resolvers again) while the running Master keeps serving CD's files (tls.yml in effect until
 * the recreate, masterTls.inEffect); the Master is recreated; only then is the config regenerated
 * without tls.yml — the old acme.json, left in place, serves from then on.
 */
export async function disableMaster(o: { emit: Emit; requestedBy: string }): Promise<void> {
  await setSource('TRAEFIK_ACME');
  for (const m of await masters()) await traefikService.generateConfig(m.id);
  for (const m of await masters()) {
    if (!(await findContainerByName(m.containerName))) continue; // not deployed: nothing served, nothing to keep
    await recreate(m, o.emit);
    await traefikService.generateConfig(m.id); // the new container runs the resolvers: tls.yml and the key copies go now
    await syncTlsNow(o.requestedBy);
    o.emit(`${m.name}: recreated on TRAEFIK_ACME; CD's files removed after the recreate`);
  }
}
