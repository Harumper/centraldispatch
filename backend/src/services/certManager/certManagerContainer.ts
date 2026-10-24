// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — provisioning of the cd-certs container by the API (the error-pages pattern, minus its
 * two traps): at API start it is created if missing, started if stopped, kept if its spec matches.
 *  - image FIRST: the API's own image is checked (pulled by tag if ever missing) before anything —
 *    a container is never removed before its replacement can be created;
 *  - drift (spec hash differs — a new image, a changed flag) is REPORTED (log + CertManagerState),
 *    never fixed by a destructive automatic replacement: `recreateCertManager` is the explicit
 *    gesture, and it starts the new container BEFORE removing the old one.
 *  - Night lot 4 — the ONE exception, the image: cd-certs runs the API's image, so after a deploy it
 *    lags until recreated. A PURE image drift (the container's spec recomputed with ITS OWN image
 *    matches its label: only the image differs) is reconciled at API start with that same gesture
 *    (`recreateCertManager`). A settings drift — alone or with the image — stays reported for the
 *    operator. Idempotent: once recreated, image and spec match — no recreate at the next start.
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

export type EnsureResult = { action: 'created' | 'started' | 'kept' | 'drift' | 'recreated' | 'skipped' | 'disabled'; reason?: string };

/**
 * Night lot 4 — only the IMAGE differs: another image id than the API's, and the container's spec recomputed
 * with its own image is exactly its label (no setting changed). Unknown image id → false (never a guess).
 */
export function pureImageDrift(me: SelfContainer, found: { ImageID?: string; Labels?: Record<string, string> }): boolean {
  if (!found.ImageID || found.ImageID === me.image) return false;
  return buildCertManagerSpec({ ...me, image: found.ImageID }).Labels![SPEC_LABEL] === found.Labels?.[SPEC_LABEL];
}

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
    if (!found) { await createAndStart(client, spec, me.networks); await recordDrift(null); console.log(`[CertManager] ${CERT_MANAGER_NAME} created`); return { action: 'created' }; }
    if (found.State !== 'running') await client.getContainer(found.Id).start();
    if (found.Labels?.[SPEC_LABEL] !== spec.Labels![SPEC_LABEL]) {
      if (pureImageDrift(me, found)) { // night lot 4: the image follows the API — the settings never do on their own
        console.log(`[CertManager] ${CERT_MANAGER_NAME} runs another image than the API (${found.ImageID?.slice(7, 19)} → ${me.image.slice(7, 19)}), settings unchanged — recreating it`);
        await recreateCertManager(client);
        return { action: 'recreated', reason: 'image' };
      }
      const reason = `${CERT_MANAGER_NAME} differs from its spec (new image or changed settings) — kept running as is; recreate it explicitly (certsMaster cert-manager-recreate)`;
      console.warn(`[CertManager] DRIFT: ${reason}`);
      await recordDrift(reason);
      return { action: 'drift', reason };
    }
    await recordDrift(null);
    return { action: found.State !== 'running' ? 'started' : 'kept' };
  } catch (e) {
    console.error(`[CertManager] ${CERT_MANAGER_NAME} not ensured:`, (e as Error).message);
    return { action: 'skipped', reason: (e as Error).message };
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
  const old = await findContainerByName(CERT_MANAGER_NAME, { client });
  if (!old) { await createAndStart(client, spec, me.networks); await recordDrift(null); return; }
  const next = await createAndStart(client, { ...spec, name: `${CERT_MANAGER_NAME}-next` }, me.networks);
  await client.getContainer(old.Id).stop({ t: 10 }).catch(() => {}); // SIGTERM: it finishes cleanly; a running job is failed at the next start
  await client.getContainer(old.Id).remove({ force: true });
  await next.rename({ name: CERT_MANAGER_NAME });
  await recordDrift(null);
  console.log(`[CertManager] ${CERT_MANAGER_NAME} recreated on its current spec`);
}
