// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The guarded switch of the Master to CD's certificates (certificate socle, lot 2 — runbook in
 * docs/design/ha-certs.md). Run inside the API container:
 *   node dist/cli/certsMaster.js <command>      (dev: npx tsx src/cli/certsMaster.ts <command>)
 *   status                         mode, issuer, directory, coverage of the Master's perimeter
 *   import [--from f.json…] [--apply]   import acme*.json WITHOUT re-issuing (dry run by default)
 *   issue-missing [--max N] [--allow-staging]   issue what no certificate covers yet (refused from
 *                                  Let's Encrypt staging where production is expected, lot C1)
 *   enable                         → CD_FILES, refused unless the preflight passes; then recreate the Master
 *   disable                        → TRAEFIK_ACME (rollback: acme.json is never deleted) — recreates the Master
 *                                  itself; CD's files stay served until the new container runs (lot C1)
 *   cert-manager-recreate          replace the cd-certs container on its current spec (a reported drift)
 * Lot CM: the engine is the cert-manager container — issue-missing and the tls.yml writes are jobs it
 * runs (this CLI waits for them); enable is refused while it is not beating.
 */
import prisma from '../config/database.js';
import traefikService from '../services/traefikService.js';
import { findContainerByName } from '../services/traefik/dockerClient.js';
import { masterFilesPreflight } from '../services/certSocle/master/preflight.js';
import { importAcmeFiles, masterAcmeFiles } from '../services/certSocle/master/acmeImport.js';
import { issueMissing } from '../services/certSocle/certPlanner.js';
import { stagingWhereProductionExpected } from '../services/certSocle/directoryGuard.js';
import { ensureAcmeChannel } from '../services/certSocle/master/acmeChannel.js';
import { loadEeModule } from '../eeRegistry.js';
import { renewalHealth } from '../services/certSocle/certRenewal.js';
import { isDelegationEnabled } from '../utils/features.js';
import { engineLocal } from '../services/certManager/role.js';
import { certManagerState, enqueueCertJob, waitForJob } from '../services/certManager/certJobs.js';
import { recreateCertManager } from '../services/certManager/certManagerContainer.js';
import { dispatcherTlsStatus } from '../services/traefik/dispatcherTls/status.js';

const print = (o: unknown) => console.log(JSON.stringify(o, null, 2));
const flag = (args: string[], name: string) => args.includes(name);
const values = (args: string[], name: string) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));

/** Lot CM: tls.yml and /certs written by the cert-manager NOW (a SYNC_TLS job, waited for); in-process with a local engine. */
async function syncTlsNow(): Promise<void> {
  if (engineLocal()) return; // generateConfig writes them in-process
  await waitForJob((await enqueueCertJob('SYNC_TLS', {}, 'cli')).id, 120_000);
}

async function setMode(mode: 'CD_FILES' | 'TRAEFIK_ACME') {
  await prisma.appSettings.update({ where: { id: 'default' }, data: { masterTlsSource: mode } });
  if (mode === 'CD_FILES') await syncTlsNow(); // tls.yml in place BEFORE the routers lose their resolver
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { id: true, name: true, containerName: true } });
  for (const m of masters) {
    if (mode === 'CD_FILES') await ensureAcmeChannel(m);
    await traefikService.generateConfig(m.id); // tls.yml first, then generated.yml (routers), then traefik.yml
    console.log(`[certs-master] ${m.name}: config regenerated (${mode}) — the running Master already serves it; RECREATE it to apply the static change (resolvers, credentials, /letsencrypt).`);
  }
}

/**
 * Lot C1 — rollback without a certificate gap: the settings go back to TRAEFIK_ACME (static config
 * with its resolvers again) while the running Master keeps serving CD's files (tls.yml in effect until
 * the recreate, masterTls.inEffect); the Master is recreated; only then is the config regenerated
 * without tls.yml — the old acme.json, left in place, serves from then on.
 */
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

async function disable(): Promise<void> {
  await setMode('TRAEFIK_ACME');
  const { recreateInstanceWithProgress } = await import('../services/containerUpdate/updateOperations.js');
  for (const m of await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { id: true, name: true, containerName: true } })) {
    if (!(await findContainerByName(m.containerName))) continue; // not deployed: nothing served, nothing to keep
    await recreateInstanceWithProgress(m.id, (step, status, message) => console.log(`[certs-master] ${m.name} ${step} ${status}: ${message}`));
    await traefikService.generateConfig(m.id); // the new container runs the resolvers: tls.yml and the key copies go now
    await syncTlsNow();
    console.log(`[certs-master] ${m.name}: recreated on TRAEFIK_ACME; CD's files removed after the recreate`);
  }
}

export async function main(argv: string[]): Promise<number> {
  await loadEeModule('masterHa'); // regenerated configs keep the HA bits when the edition has them
  if (isDelegationEnabled()) await loadEeModule('delegation'); // lot 5: a regenerated Dispatcher keeps its broker resolver
  const [cmd, ...args] = argv;
  if (cmd === 'status') {
    const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
    const cm = await certManagerState();
    print({
      masterTlsSource: s?.masterTlsSource, ...(await masterFilesPreflight()), renewalFailing: await renewalHealth(), // lot C1: failures visible
      dispatchers: await dispatcherTlsStatus(), // lot C2: handovers, broker identities
      certManager: { alive: cm.alive, active: cm.state?.active ?? false, beatAt: cm.state?.beatAt ?? null, drift: cm.state?.driftReason ?? null, health: cm.state?.summary ?? null }, // lot CM
    });
    return 0;
  }
  if (cmd === 'import') {
    const files = values(args, '--from');
    print(await importAcmeFiles(files.length ? files : await masterAcmeFiles(), { apply: flag(args, '--apply') }));
    return 0;
  }
  if (cmd === 'issue-missing') {
    const refused = flag(args, '--allow-staging') ? null : await stagingWhereProductionExpected(); // lot C1
    if (refused) { print({ refused, hint: 'a bench may pass --allow-staging' }); return 2; }
    const max = Number(values(args, '--max')[0] ?? 3);
    if (engineLocal()) { print(await issueMissing({ max })); return 0; }
    const job = await enqueueCertJob('ISSUE_MISSING', { max, filesMode: true, allowStaging: flag(args, '--allow-staging') }, 'cli');
    print((await waitForJob(job.id, 15 * 60_000)).result); // lot CM: run by the cert-manager
    return 0;
  }
  if (cmd === 'enable') {
    const p = await masterFilesPreflight();
    if (!p.ok) { print({ refused: 'preflight failed — import and/or issue-missing first, with the issuer on', ...p }); return 2; }
    if (!engineLocal() && !(await certManagerState()).alive) { print({ refused: 'the cert-manager (cd-certs) is not beating: nothing would write tls.yml nor renew — check docker logs cd-certs' }); return 2; }
    await setMode('CD_FILES');
    return 0;
  }
  if (cmd === 'disable') {
    const ha = await haBlocksDisable(); // lot C4
    if (ha) { print({ refused: ha }); return 2; }
    await disable(); return 0;
  }
  if (cmd === 'cert-manager-recreate') { await recreateCertManager(); return 0; }
  console.error('usage: certsMaster status | import [--from f…] [--apply] | issue-missing [--max N] | enable | disable | cert-manager-recreate');
  return 1;
}

if (process.argv[1] && /certsMaster\.(ts|js)$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => prisma.$disconnect().then(() => process.exit(code)), (e) => { console.error((e as Error).message); process.exit(1); });
}
