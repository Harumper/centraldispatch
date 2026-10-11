// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — `masterHa standby …` (multi-machine data plane):
 *   standby add --name N [--replicas R]   a standby host: prints the registration of its cd-agent
 *                                         (run it with --mirror-root on the standby host)
 *   standby list | remove --name N
 *   standby kit --name N [--out DIR] [--mirror-root /srv/cd-standby]   compose.yml + haproxy.cfg
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import prisma from '../../../config/database.js';
import { docker } from '../../../services/traefik/dockerClient.js';
import { resolveTraefikImage } from '../../../services/appSettingsService.js';
import { publicEntryPoints } from '../haTopology.js';
import { addStandby, listStandby, removeStandby } from './standbyService.js';
import { buildStandbyKit } from './standbyKit.js';
import { xhNetworkName } from './overlay.js';

const print = (o: unknown) => console.log(JSON.stringify(o, null, 2));
const arg = (args: string[], name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
export const DEFAULT_MIRROR_ROOT = '/srv/cd-standby';

async function kit(name: string, out: string, mirrorRoot: string): Promise<void> {
  const host = await prisma.haStandbyHost.findUniqueOrThrow({ where: { name }, include: { master: { include: { entryPoints: true, children: { select: { containerName: true } } } } } });
  const s = await prisma.appSettings.findUniqueOrThrow({ where: { id: 'default' } });
  const self = await docker.getContainer(os.hostname()).inspect().catch(() => null);
  const k = buildStandbyKit({
    master: host.master.containerName, replicas: host.replicas, ports: publicEntryPoints(host.master), edgeSubnet: s.masterEdgeSubnet ?? '',
    traefikImage: await resolveTraefikImage(), xhNetworks: host.master.children.map((c) => xhNetworkName(c.containerName)), mirrorRoot,
    errorsImage: self?.Config?.Image ?? null,
  });
  await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, 'compose.yml'), k.compose);
  await fs.writeFile(path.join(out, 'haproxy.cfg'), k.haproxyCfg);
  print({ written: [path.join(out, 'compose.yml'), path.join(out, 'haproxy.cfg')], next: 'on the standby host: docker compose up -d (after the swarm join and the first mirror)' });
}

export async function standbyMain(args: string[]): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === 'add') {
    const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { id: true } });
    if (masters.length !== 1) throw new Error('exactly one Master expected');
    const r = await addStandby({ masterId: masters[0].id, name: arg(rest, '--name') ?? '', replicas: arg(rest, '--replicas') ? Number(arg(rest, '--replicas')) : undefined });
    print({ standbyId: r.standbyId, expiresAt: r.registration.expiresAt, register: r.registration.command, run: `cd-agent run --mirror-root ${DEFAULT_MIRROR_ROOT}` });
    return 0;
  }
  if (sub === 'list') { print((await listStandby()).map((h) => ({ name: h.name, master: h.master.containerName, replicas: h.replicas, agent: h.consumer.agentVersion, host: h.consumer.agentHost, revoked: !!h.consumer.revokedAt, lastSyncAt: h.lastSyncAt, lastError: h.lastError }))); return 0; }
  if (sub === 'remove') { await removeStandby(arg(rest, '--name') ?? ''); return 0; }
  if (sub === 'kit') { await kit(arg(rest, '--name') ?? '', arg(rest, '--out') ?? '.', arg(rest, '--mirror-root') ?? DEFAULT_MIRROR_ROOT); return 0; }
  console.error('usage: masterHa standby add --name N [--replicas R] | list | remove --name N | kit --name N [--out DIR] [--mirror-root DIR]');
  return 1;
}
