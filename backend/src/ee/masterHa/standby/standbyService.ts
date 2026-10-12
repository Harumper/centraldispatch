// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — standby hosts of a Master (data-plane HA). A standby host runs a cd-agent registered as
 * the standby of ONE Master (a CertConsumer with a HaStandbyHost row, no broker perimeter); started
 * with --mirror-root (consent of its operator), it mirrors that Master's data plane:
 *  CD → agent: mirror {root, digest, files[{path, sha256, mode}]} — every 10 s while its digest differs
 *  agent → CD: mirror-fetch {root, paths} (only files of the manifest of ITS Master), mirror-status {digest, ok, error?}
 * Standby replicas + a local cd-edge (standbyKit.ts) serve from the mirror; Traefik reloads the
 * dynamic directory on change. Issuance, renewal and the UI stay on the primary (paused during an
 * outage of the primary): control-plane HA is a separate, later programme.
 */
import { randomBytes } from 'node:crypto';
import prisma from '../../../config/database.js';
import { hashSecret, newSecret } from '../../delegation/certBroker/consumerToken.js';
import { mintFor, type MintedRegistration } from '../../agent/registrationService.js';
import { isOnline, send } from '../../agent/agentRegistry.js';
import { haActive, MAX_REPLICAS } from '../haTopology.js';
import { buildBundle, readBundleFiles, MIRROR_PATH } from './standbyBundle.js';
import { cut } from '../../agent/agentRegistry.js';

export class StandbyError extends Error {}
const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;

export async function addStandby(input: { masterId: string; name: string; replicas?: number }): Promise<{ registration: MintedRegistration; standbyId: string }> {
  if (!NAME.test(input.name)) throw new StandbyError('name: lower-case letters, digits and dashes');
  const replicas = input.replicas ?? 2;
  if (replicas < 1 || replicas > MAX_REPLICAS) throw new StandbyError(`1 to ${MAX_REPLICAS} standby replicas`);
  const master = await prisma.traefikInstance.findUnique({ where: { id: input.masterId }, select: { id: true, role: true } });
  if (master?.role !== 'MASTER') throw new StandbyError('not a Master');
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, masterReplicas: true, masterEdgeSubnet: true } });
  if (!haActive(settings)) throw new StandbyError('the Master must already run in one-machine HA (files mode, ≥ 2 replicas, cd-edge) — enable it first');
  const consumer = await prisma.certConsumer.create({ data: { name: `standby:${input.name}`, tokenHash: hashSecret(newSecret()), custody: 'ISOLATED' }, select: { id: true } });
  const host = await prisma.haStandbyHost.create({ data: { name: input.name, masterId: master.id, consumerId: consumer.id, replicas } });
  return { registration: await mintFor(consumer.id), standbyId: host.id };
}

export const listStandby = () => prisma.haStandbyHost.findMany({ include: { master: { select: { containerName: true } }, consumer: { select: { revokedAt: true, agentVersion: true, agentHost: true, lastUsedAt: true } } }, orderBy: { createdAt: 'asc' } });

/**
 * Lot C4 — a removed standby host: its live channel is cut at once (its certificate stops opening one
 * with the consumer gone), its identity deleted (cascades to the standby row), and the identities other
 * standby additions left behind (an interrupted `standby add`: a `standby:` consumer with no host) purged.
 */
export async function removeStandby(name: string): Promise<{ purged: number }> {
  const host = await prisma.haStandbyHost.findUnique({ where: { name }, select: { consumerId: true } });
  if (!host) throw new StandbyError('no such standby host');
  cut(host.consumerId, 'standby host removed');
  await prisma.certConsumer.delete({ where: { id: host.consumerId } }); // cascades to the standby row
  const { count } = await prisma.certConsumer.deleteMany({ where: { name: { startsWith: 'standby:' }, standbyHost: null, backendId: null, instanceId: null } });
  return { purged: count };
}

async function hostOf(consumerId: string) {
  return prisma.haStandbyHost.findUnique({ where: { consumerId }, include: { master: { select: { containerName: true } } } });
}

/** mirror-fetch: ONLY a standby host, only files of ITS Master's current manifest. */
export async function mirrorFetch(consumerId: string, paths: unknown): Promise<{ files: Array<{ path: string; content: string }> }> {
  const host = await hostOf(consumerId);
  if (!host) throw new StandbyError('not a standby host');
  if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string' || !MIRROR_PATH.test(p))) throw new StandbyError('invalid paths');
  const listed = new Set((await buildBundle(host.master.containerName)).files.map((f) => f.path));
  const missing = (paths as string[]).filter((p) => !listed.has(p));
  if (missing.length) throw new StandbyError(`not in the data plane: ${missing.join(', ')}`);
  return { files: await readBundleFiles(host.master.containerName, paths as string[]) };
}

export async function mirrorStatus(consumerId: string, msg: { digest?: unknown; ok?: unknown; error?: unknown }): Promise<void> {
  const host = await hostOf(consumerId);
  if (!host) throw new StandbyError('not a standby host');
  const ok = msg.ok === true && typeof msg.digest === 'string';
  await prisma.haStandbyHost.update({ where: { id: host.id }, data: ok ? { lastDigest: msg.digest as string, lastSyncAt: new Date(), lastError: null } : { lastError: typeof msg.error === 'string' ? msg.error.slice(0, 500) : 'mirror failed' } });
}

const lastSent = new Map<string, { digest: string; at: number }>();

/** One pass: every connected standby whose mirror differs gets the manifest (re-sent at most every 30 s). */
export async function syncStandbyHosts(): Promise<number> {
  let sent = 0;
  for (const host of await prisma.haStandbyHost.findMany({ where: { consumer: { revokedAt: null } }, include: { master: { select: { containerName: true } } } })) {
    if (!isOnline(host.consumerId)) continue;
    const bundle = await buildBundle(host.master.containerName);
    if (bundle.digest === host.lastDigest) continue;
    const prev = lastSent.get(host.id);
    if (prev && prev.digest === bundle.digest && Date.now() - prev.at < 30_000) continue;
    if (send(host.consumerId, { type: 'mirror', root: bundle.root, digest: bundle.digest, files: bundle.files.map(({ path, sha256, mode }) => ({ path, sha256, mode })), nonce: randomBytes(4).toString('hex') })) {
      lastSent.set(host.id, { digest: bundle.digest, at: Date.now() }); sent++;
    }
  }
  return sent;
}
