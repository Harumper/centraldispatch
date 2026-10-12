// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The guarded switch of Master HA on one machine (lot 3, docs/design/ha-certs.md). In the API
 * container: node dist/ee/masterHa/masterHaCli.js <command>   (dev: npx tsx src/ee/masterHa/masterHaCli.ts <command>)
 *   status                    replicas, edge, the edge's view of every replica
 *   enable --replicas N       N ≥ 2. Requires stateless Masters (masterTlsSource = CD_FILES), no UDP
 *                             entry point. Cut-over: replicas up first, then the Master releases the
 *                             host ports and the edge takes them at once (ONE short gap, ~1-2 s, the
 *                             only one), then a rolling recreate of the Master behind the edge.
 *   disable                   back to a single Master holding the host ports (one short gap: its
 *                             recreate — it was stopped while the other replicas still served).
 *   edge-recreate             lot C4: replace a drifted edge (image pulled first, new container started before the old goes)
 *   standby …                 étape 5: standby hosts mirroring the data plane (standby/standbyCli.ts)
 */
import prisma from '../../config/database.js';
import { loadEeModule } from '../../eeRegistry.js';
import traefikService from '../../services/traefikService.js';
import { docker, findContainerByName } from '../../services/traefik/dockerClient.js';
import { haActive, publicEntryPoints, MAX_REPLICAS, edgeName, replicaNames, serverName } from './haTopology.js';
import { ensureEdgeNetwork, ensureEdge, removeEdge, removeEdgeNetwork, edgeAdminSocket, edgeDrift, recreateEdge } from './edge.js';
import { ensureReplicas } from './replicas.js';
import { serverStats, setServerState } from './haAdmin.js';
import { teardownMasterHa } from './haReconcile.js';

const print = (o: unknown) => console.log(JSON.stringify(o, null, 2));
const log = (step: string, status: string, message: string) => console.log(`[masterHa] ${step} ${status}: ${message}`);

async function theMaster() {
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, include: { entryPoints: true } });
  if (masters.length !== 1) throw new Error(`exactly one Master expected (found ${masters.length})`);
  return masters[0];
}

async function status() {
  const s = await prisma.appSettings.findUniqueOrThrow({ where: { id: 'default' } });
  const m = await theMaster();
  const replicas = await Promise.all(replicaNames(m.containerName, s.masterReplicas).map(async (name) => ({
    name, container: (await findContainerByName(name))?.State ?? 'absent',
    edge: haActive(s) ? (await serverStats(edgeAdminSocket(m.containerName), serverName(m.containerName, name)).catch(() => [])).map((x) => `${x.backend}:${x.status}`) : [],
  })));
  print({ active: haActive(s), masterTlsSource: s.masterTlsSource, masterReplicas: s.masterReplicas, edgeSubnet: s.masterEdgeSubnet, edge: (await findContainerByName(edgeName(m.containerName)))?.State ?? 'absent', edgeDrift: await edgeDrift(m.containerName, publicEntryPoints(m)), replicas });
}

async function enable(n: number) {
  const s = await prisma.appSettings.findUniqueOrThrow({ where: { id: 'default' } });
  if (s.masterTlsSource !== 'CD_FILES') throw new Error('Master HA needs stateless Masters: switch the certificates first (certsMaster enable) — two ACME Masters would issue twice');
  if (!Number.isInteger(n) || n < 2 || n > MAX_REPLICAS) throw new Error(`--replicas must be 2..${MAX_REPLICAS}`);
  const m = await theMaster();
  if (m.entryPoints.some((e) => e.transport === 'UDP')) throw new Error('a UDP entry point cannot sit behind the L4 edge (HAProxy is TCP only)');
  const primary = await findContainerByName(m.containerName);
  if (!primary) throw new Error(`${m.containerName} is not deployed`);
  const subnet = await ensureEdgeNetwork(m.containerName);
  await prisma.appSettings.update({ where: { id: 'default' }, data: { masterReplicas: n, masterEdgeSubnet: subnet } });
  await traefikService.generateConfig(m.id); // traefik.yml: /ping + PROXY protocol trusting the edge subnet only
  const replicas = await ensureReplicas(m.containerName, n); // read the NEW static: ready behind the edge
  log('cutover', 'in_progress', `replicas up (${replicas.slice(1).join(', ')}); edge takes the host ports`);
  const edge = await ensureEdge(m.containerName, publicEntryPoints(m), replicas, { start: false });
  await docker.getContainer(primary.Id).stop({ t: 1 }); // releases the host ports (Traefik's graceful stop would hold them seconds)…
  await edge.start(); // …taken at once: traffic → the replicas
  log('cutover', 'done', 'edge serving');
  const { recreateInstanceWithProgress } = await import('../../services/containerUpdate/updateOperations.js');
  await recreateInstanceWithProgress(m.id, (step, st, msg) => log(step, st, msg)); // rolling: the Master comes back without host ports
}

async function disable() {
  const m = await theMaster();
  // The Master leaves the pool and stops WHILE the other replicas still serve: only the recreate
  // below falls in the gap (not its graceful stop).
  const primary = await findContainerByName(m.containerName);
  await setServerState(edgeAdminSocket(m.containerName), serverName(m.containerName, m.containerName), 'maint').catch(() => {});
  if (primary?.State === 'running') await docker.getContainer(primary.Id).stop({ t: 1 });
  await prisma.appSettings.update({ where: { id: 'default' }, data: { masterReplicas: 1, masterEdgeSubnet: null } });
  await traefikService.generateConfig(m.id); // static back to no PROXY protocol, no ping
  await removeEdge(m.containerName); // releases the host ports…
  const { recreateInstanceWithProgress } = await import('../../services/containerUpdate/updateOperations.js');
  await recreateInstanceWithProgress(m.id, (step, st, msg) => log(step, st, msg)); // …the single Master takes them back
  await teardownMasterHa(m.containerName);
  await removeEdgeNetwork(m.containerName).catch(() => {});
}

/** Lot C4: `--replicas N` is required and must be a number (its absence used to yield NaN). */
export function replicasArg(args: string[]): number {
  const i = args.indexOf('--replicas');
  const v = i >= 0 ? args[i + 1] : undefined;
  if (v === undefined || !/^\d+$/.test(v)) throw new Error(`--replicas N is required (2..${MAX_REPLICAS})`);
  return Number(v);
}

export async function main(argv: string[]): Promise<number> {
  await loadEeModule('masterHa'); // this process's core paths (generateConfig, recreate) go through the hooks too
  const [cmd, ...args] = argv;
  if (cmd === 'status') { await status(); return 0; }
  if (cmd === 'enable') { await enable(replicasArg(args)); await status(); return 0; }
  if (cmd === 'disable') { await disable(); await status(); return 0; }
  if (cmd === 'edge-recreate') { const s = await prisma.appSettings.findUniqueOrThrow({ where: { id: 'default' } }); const m = await theMaster(); await recreateEdge(m.containerName, publicEntryPoints(m), replicaNames(m.containerName, s.masterReplicas)); await status(); return 0; } // lot C4: the explicit gesture
  if (cmd === 'standby') return (await import('./standby/standbyCli.js')).standbyMain(args); // étape 5: multi-machine data plane
  console.error('usage: masterHa status | enable --replicas N | disable | edge-recreate | standby …');
  return 1;
}

if (process.argv[1] && /masterHaCli\.(ts|js)$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => prisma.$disconnect().then(() => process.exit(code)), (e) => { console.error((e as Error).message); process.exit(1); });
}
