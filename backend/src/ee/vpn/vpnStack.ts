// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lifecycle of the VPN stack — the Nebula node and the phase-2 relay — driven from Settings, so
 * nobody types a docker command. CD already creates containers (Traefik instances) through its
 * docker access; this module uses the same access and NOTHING else (the socket-proxy whitelist is
 * unchanged), with defence in depth:
 *  - only these TWO containers, with fixed names and a spec owned by this code (image pinned by
 *    digest / the API's own image, host network, NET_ADMIN + /dev/net/tun for the node, the known
 *    volumes and entrypoint). Nothing in a spec ever comes from user input — the only inputs are
 *    constants and the API container's own inspection (its image and the volumes it mounts);
 *  - idempotent: a container with the right name AND the right spec (label hash) is kept as is;
 *    one with the right name but another spec (created by compose, older image) is replaced in
 *    place — adopted, never duplicated.
 */
import { createHash } from 'crypto';
import os from 'os';
import path from 'path';
import { existsSync } from 'fs';
import type Docker from 'dockerode';
import { docker as defaultClient, findContainerByName } from '../../services/traefik/dockerClient.js';
import { VPN_CONTAINER, VPN_ENROLL_CONTAINER, NEBULA_IMAGE, VPN_CONFIG_DIR, VPN_ENROLL_SOCKET } from './vpnConstants.js';
import type { ContainerState } from './vpnContainer.js';
import { processUser } from '../../services/runtimeUser.js';

export class StackError extends Error {
  constructor(public code: 'NO_SELF' | 'DOCKER', message: string) { super(message); }
}

export const MANAGED_LABEL = 'centraldispatch.vpn';
const SPEC_LABEL = 'centraldispatch.vpn.spec';
const LOGS = { Type: 'json-file', Config: { 'max-size': '10m', 'max-file': '3' } };

/** What the API container provides: its own image (for the relay) and where its VPN volumes come from. */
export interface SelfInfo { image: string; configMount: string; enrollMount: string; relayEntrypoint: string[]; user?: string }

/** The two specs — pure, from constants and SelfInfo only. */
export function buildSpecs(self: SelfInfo): Docker.ContainerCreateOptions[] {
  const common = { NetworkMode: 'host', RestartPolicy: { Name: 'unless-stopped' }, LogConfig: LOGS };
  const specs: Docker.ContainerCreateOptions[] = [
    {
      name: VPN_CONTAINER, Image: NEBULA_IMAGE, Labels: { [MANAGED_LABEL]: 'node' },
      // Blast radius (containment lot B): host network kept, but ONLY the capabilities the tunnel needs — NET_ADMIN (tun + routes)
      // and, since lot D3, DAC_READ_SEARCH (read-only: node.key is 0600 of the API's uid 2000, and uid 0 without DAC_OVERRIDE is
      // just "other"); every default one (NET_RAW: sniffing the host's traffic, …) dropped; no privilege gain; nothing written.
      HostConfig: { ...common, CapDrop: ['ALL'], CapAdd: ['NET_ADMIN', 'DAC_READ_SEARCH'], SecurityOpt: ['no-new-privileges:true'], ReadonlyRootfs: true,
        Devices: [{ PathOnHost: '/dev/net/tun', PathInContainer: '/dev/net/tun', CgroupPermissions: 'rwm' }],
        Binds: [`${self.configMount}:/config:ro`] },
    },
    {
      name: VPN_ENROLL_CONTAINER, Image: self.image, Entrypoint: self.relayEntrypoint, Cmd: [], WorkingDir: '/app',
      Env: ['ENROLL_RELAY_CONFIG=/config/enroll-relay.json', 'ENROLL_RELAY_SOCKET=/sock/phase2.sock', 'ENROLL_RELAY_BROKER_SOCKET=/sock/broker.sock'],
      Healthcheck: { Test: ['NONE'] }, Labels: { [MANAGED_LABEL]: 'relay' },
      // Containment lot B: NO capability at all (it only listens on 4243 / 4244, above 1024, on the VPN address). Lot D3: the
      // API's own uid (2000 in the production image) — the owner of the 0660 phase-2 / broker sockets; root API (dev) → uid 0.
      ...(self.user ? { User: self.user } : {}),
      HostConfig: { ...common, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'], ReadonlyRootfs: true, Tmpfs: { '/tmp': 'rw,noexec,nosuid,size=16m' },
        Binds: [`${self.configMount}:/config:ro`, `${self.enrollMount}:/sock`] },
    },
  ];
  return specs.map((s) => ({ ...s, Labels: { ...s.Labels, [SPEC_LABEL]: createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0, 16) } }));
}

/** Inspect the API's own container (its hostname is its id): image, and the source of its VPN mounts. */
export async function selfInfo(client: Docker = defaultClient): Promise<SelfInfo> {
  const me = await client.getContainer(os.hostname()).inspect().catch(() => null);
  if (!me) throw new StackError('NO_SELF', 'The API does not run in a Docker container it can inspect: the VPN stack can only be managed from a Docker install of CentralDispatch.');
  const source = (dest: string) => {
    const m = me.Mounts.find((x) => x.Destination === dest);
    if (!m) throw new StackError('NO_SELF', `The API container has no volume at ${dest} (see docker-compose.prod.yml).`);
    return m.Type === 'volume' && m.Name ? m.Name : m.Source;
  };
  const dist = existsSync('/app/dist/ee/vpn/enrollRelay.js');
  return {
    image: me.Image, configMount: source(VPN_CONFIG_DIR), enrollMount: source(path.dirname(VPN_ENROLL_SOCKET)),
    relayEntrypoint: dist ? ['node', 'dist/ee/vpn/enrollRelay.js'] : ['npx', 'tsx', 'src/ee/vpn/enrollRelay.ts'],
    ...(processUser() ? { user: processUser()! } : {}),
  };
}

async function ensureImage(client: Docker, image: string): Promise<void> {
  if (await client.getImage(image).inspect().then(() => true, () => false)) return;
  console.log(`[VPN] Pulling ${image}...`);
  await new Promise<void>((resolve, reject) => client.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
    if (err) return reject(err);
    client.modem.followProgress(stream, (e: Error | null) => (e ? reject(e) : resolve()));
  }));
}

/** Create (or replace a non-conforming one) then start — idempotent. */
async function ensureUp(client: Docker, spec: Docker.ContainerCreateOptions): Promise<void> {
  const name = spec.name!;
  const found = await findContainerByName(name, { client });
  if (found && found.Labels?.[SPEC_LABEL] !== spec.Labels![SPEC_LABEL]) {
    console.log(`[VPN] Adopting ${name}: replaced by the CentralDispatch-managed spec.`);
    await client.getContainer(found.Id).remove({ force: true });
  } else if (found) {
    if (found.State !== 'running') await client.getContainer(found.Id).start();
    return;
  }
  await ensureImage(client, spec.Image!);
  await (await client.createContainer(spec)).start();
}

/** Bring the stack up — the node files must already be written (vpnService), or Nebula crash-loops. */
export async function stackUp(client: Docker = defaultClient, self?: SelfInfo): Promise<void> {
  try {
    for (const spec of buildSpecs(self ?? await selfInfo(client))) await ensureUp(client, spec);
  } catch (e) {
    if (e instanceof StackError) throw e;
    throw new StackError('DOCKER', (e as Error).message);
  }
}

/** Stop and remove both containers (only these names). */
export async function stackDown(client: Docker = defaultClient): Promise<void> {
  for (const name of [VPN_ENROLL_CONTAINER, VPN_CONTAINER]) {
    const found = await findContainerByName(name, { client });
    if (found) await client.getContainer(found.Id).remove({ force: true });
  }
}

export async function stackState(client: Docker = defaultClient): Promise<{ node: ContainerState; relay: ContainerState }> {
  const state = async (name: string): Promise<ContainerState> => {
    const c = await findContainerByName(name, { client }).catch(() => null);
    return !c ? 'absent' : c.State === 'running' ? 'running' : 'stopped';
  };
  return { node: await state(VPN_CONTAINER), relay: await state(VPN_ENROLL_CONTAINER) };
}
