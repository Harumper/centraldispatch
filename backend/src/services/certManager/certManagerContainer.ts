// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — provisioning of the cd-certs container by the API (the error-pages pattern, minus its
 * two traps): at API start it is created if missing, started if stopped, kept if its spec matches.
 *  - image FIRST: the API's own image is checked (pulled by tag if ever missing) before anything —
 *    a container is never removed before its replacement can be created;
 *  - drift (spec hash differs: a new image, a changed setting) is reconciled at API start with the explicit gesture
 *    (`recreateCertManager`: the new container starts BEFORE the old one goes). Every setting of cd-certs derives from
 *    the API's own container, so a drift always means « cd-certs lags the API », never « the operator wanted something
 *    else »: the image AND the settings follow. (Night lot 4 recreated a PURE image drift only — a release that changed
 *    the spec template itself, same operator settings, was merely reported: cd-certs stayed on the old image.)
 *  - a failure (recreate, pull, Docker) is RECORDED (CertManagerState.driftReason → the UI's alert), never a log line
 *    alone; the next start, or the Recreate button, tries again. Idempotent: once recreated, the spec matches.
 * Idempotent; never throws at start-up (the API must come up to fix what is wrong).
 */
import os from 'node:os';
import fs from 'node:fs';
import type Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker, findContainerByName } from '../traefik/dockerClient.js';
import { buildCertManagerSpec, composeNetworks, SPEC_LABEL, type SelfContainer } from './certManagerSpec.js';
import { CERT_MANAGER_NAME, engineLocal } from './role.js';
import { processUser } from '../runtimeUser.js';

const NEXT_NAME = `${CERT_MANAGER_NAME}-next`;

export type EnsureResult = { action: 'created' | 'started' | 'kept' | 'drift' | 'recreated' | 'skipped' | 'disabled'; reason?: string };

/**
 * Containment lot D1 — cd-certs needs the database and egress only (no one reaches it by name, it never calls Docker):
 * pinned to net-data by NAME (CERT_MANAGER_NETWORK, default traefik_manager_net), never every network the API joins
 * (the UI / DNS / Docker-proxy networks). API not on it → its first compose network alone, as before.
 */
export function certManagerNetworks(apiNetworks: string[]): string[] {
  const wanted = process.env.CERT_MANAGER_NETWORK || 'traefik_manager_net';
  return apiNetworks.includes(wanted) ? [wanted] : composeNetworks(apiNetworks).slice(0, 1);
}

async function self(client: Docker): Promise<(SelfContainer & { tag: string }) | null> {
  const me = await client.getContainer(os.hostname()).inspect().catch(() => null);
  if (!me) return null; // not in a container it can inspect (tests, bare metal)
  const env = Object.fromEntries((me.Config.Env ?? []).map((e) => [e.slice(0, e.indexOf('=')), e.slice(e.indexOf('=') + 1)]));
  return {
    image: me.Image, tag: me.Config.Image, user: me.Config.User || processUser() || undefined, env, // lot D3: the image drops to 2000 in its entrypoint
    mounts: me.Mounts as SelfContainer['mounts'], networks: certManagerNetworks(Object.keys(me.NetworkSettings?.Networks ?? {})),
    hasDist: fs.existsSync('/app/dist/certManager/main.js'),
  };
}

/** Pull-first: the image must be there before any container is touched. */
async function ensureImage(client: Docker, id: string, tag: string): Promise<void> {
  if (await client.getImage(id).inspect().then(() => true, () => false)) return;
  console.log(`[CertManager] image ${tag} missing locally — pulling before anything else`);
  await new Promise<void>((resolve, reject) => client.pull(tag, (err: Error | null, stream: NodeJS.ReadableStream) => (err ? reject(err) : client.modem.followProgress(stream, (e: Error | null) => (e ? reject(e) : resolve())))));
}

async function recordDrift(reason: string | null): Promise<void> {
  const epoch = new Date(0);
  await prisma.certManagerState.upsert({ where: { id: 'default' }, create: { id: 'default', startedAt: epoch, beatAt: epoch, driftReason: reason }, update: { driftReason: reason } });
}

/**
 * A recreate interrupted between creating cd-certs-next and renaming it: its name would conflict with the next try,
 * and with the old one already gone it would be a SECOND engine beside a fresh cd-certs. Removed before any creation.
 */
async function removeStaleNext(client: Docker): Promise<void> {
  const stale = await findContainerByName(NEXT_NAME, { client });
  if (!stale) return;
  console.warn(`[CertManager] removing a leftover ${NEXT_NAME} (an interrupted recreate)`);
  await client.getContainer(stale.Id).remove({ force: true });
}

async function createAndStart(client: Docker, spec: Docker.ContainerCreateOptions, networks: string[]): Promise<Docker.Container> {
  const c = await client.createContainer(spec);
  for (const n of composeNetworks(networks).slice(1)) await client.getNetwork(n).connect({ Container: c.id });
  await c.start();
  return c;
}

export async function ensureCertManager(client: Docker = docker): Promise<EnsureResult> {
  if (process.env.CERT_MANAGER_AUTOPROVISION === 'false' || engineLocal()) return { action: 'disabled' }; // CERT_ENGINE=local: the engine runs in the API
  try {
    const me = await self(client);
    if (!me) return { action: 'skipped', reason: 'the API is not in an inspectable container' };
    await ensureImage(client, me.image, me.tag);
    const spec = buildCertManagerSpec(me);
    const found = await findContainerByName(CERT_MANAGER_NAME, { client });
    if (!found) { await removeStaleNext(client); await createAndStart(client, spec, me.networks); await recordDrift(null); console.log(`[CertManager] ${CERT_MANAGER_NAME} created`); return { action: 'created' }; }
    if (found.State !== 'running') await client.getContainer(found.Id).start();
    if (found.Labels?.[SPEC_LABEL] !== spec.Labels![SPEC_LABEL]) {
      const what = found.ImageID && found.ImageID !== me.image ? 'image' : 'settings';
      console.log(`[CertManager] ${CERT_MANAGER_NAME} lags the API (${what === 'image' ? `image ${found.ImageID?.slice(7, 19)} → ${me.image.slice(7, 19)}` : 'settings'}) — recreating it on the API's current spec`);
      await recreateCertManager(client);
      return { action: 'recreated', reason: what };
    }
    await recordDrift(null);
    return { action: found.State !== 'running' ? 'started' : 'kept' };
  } catch (e) {
    const reason = `${CERT_MANAGER_NAME} not brought in line with the API: ${(e as Error).message}`;
    console.error(`[CertManager] ${reason}`);
    await recordDrift(reason).catch(() => {}); // the database itself may be what failed: the log line stays
    return { action: 'drift', reason };
  }
}

/** Part B — the cd-certs container as Docker lists it (read only, for the canvas info panel): image, image id, state; null when absent / no Docker. */
export async function certManagerContainerInfo(client: Docker = docker): Promise<{ image: string; imageId: string; state: string; status: string } | null> {
  const c = await findContainerByName(CERT_MANAGER_NAME, { client }).catch(() => null);
  return c ? { image: c.Image, imageId: c.ImageID, state: c.State, status: c.Status } : null;
}

/** The explicit replacement: image first, the new container started BEFORE the old one goes, then renamed. */
export async function recreateCertManager(client: Docker = docker): Promise<void> {
  const me = await self(client);
  if (!me) throw new Error('the API is not in an inspectable container');
  await ensureImage(client, me.image, me.tag);
  const spec = buildCertManagerSpec(me);
  await removeStaleNext(client);
  const old = await findContainerByName(CERT_MANAGER_NAME, { client });
  if (!old) { await createAndStart(client, spec, me.networks); await recordDrift(null); return; }
  const next = await createAndStart(client, { ...spec, name: NEXT_NAME }, me.networks);
  await client.getContainer(old.Id).stop({ t: 10 }).catch(() => {}); // SIGTERM: it finishes cleanly; a running job is failed at the next start
  await client.getContainer(old.Id).remove({ force: true });
  await next.rename({ name: CERT_MANAGER_NAME });
  await recordDrift(null);
  console.log(`[CertManager] ${CERT_MANAGER_NAME} recreated on its current spec`);
}
