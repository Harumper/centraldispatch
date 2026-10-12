// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The guarded switch of the Master to CD's certificates (certificate socle, lot 2 — runbook in
 * docs/design/ha-certs.md). Run inside the API container:
 *   node dist/cli/certsMaster.js <command>      (dev: npx tsx src/cli/certsMaster.ts <command>)
 *   status                         mode, issuer, directory, coverage of the Master's perimeter
 *   import [--from f.json…] [--apply]   import acme*.json WITHOUT re-issuing (dry run by default)
 *   issue-missing [--max N] [--allow-staging]   issue what no certificate covers yet (refused from
 *                                  Let's Encrypt staging where production is expected, lot C1)
 *   enable [--no-recreate]         → CD_FILES, refused unless the preflight passes; then RECREATES the Master
 *                                  (lot B: by default; --no-recreate says it was NOT recreated)
 *   disable                        → TRAEFIK_ACME (rollback: acme.json is never deleted) — recreates the Master
 *                                  itself; CD's files stay served until the new container runs (lot C1)
 *   cert-manager-recreate          replace the cd-certs container on its current spec (a reported drift)
 * Lot UI-2b: enable / disable are services/certSocle/master/masterSwitch.ts — the UI runs the same code.
 * Lot CM: the engine is the cert-manager container — issue-missing and the tls.yml writes are jobs it
 * runs (this CLI waits for them); enable is refused while it is not beating.
 */
import prisma from '../config/database.js';
import { masterFilesPreflight } from '../services/certSocle/master/preflight.js';
import { importAcmeFiles, masterAcmeFiles } from '../services/certSocle/master/acmeImport.js';
import { issueMissing } from '../services/certSocle/certPlanner.js';
import { stagingWhereProductionExpected } from '../services/certSocle/directoryGuard.js';
import { loadEeModule } from '../eeRegistry.js';
import { renewalHealth } from '../services/certSocle/certRenewal.js';
import { isDelegationEnabled } from '../utils/features.js';
import { engineLocal } from '../services/certManager/role.js';
import { certManagerState, enqueueCertJob, waitForJob } from '../services/certManager/certJobs.js';
import { haBlocksDisable, enableRefusal, disableRefusal, enableMaster, disableMaster, PREFLIGHT_REFUSED } from '../services/certSocle/master/masterSwitch.js';
import { recreateCertManager } from '../services/certManager/certManagerContainer.js';
import { dispatcherTlsStatus } from '../services/traefik/dispatcherTls/status.js';

const print = (o: unknown) => console.log(JSON.stringify(o, null, 2));
const flag = (args: string[], name: string) => args.includes(name);
const values = (args: string[], name: string) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));
const emit = (line: string) => console.log(`[certs-master] ${line}`);

export { haBlocksDisable }; // lot C4 — the guard lives in services/certSocle/master/masterSwitch.ts (shared with the UI, lot UI-2b)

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
    const r = await enableRefusal();
    if (r) { print(r.code === 'CERT_MANAGER_DOWN' ? { refused: r.refused } : { ...r.preflight, refused: r.code === 'STAGING_REFUSED' ? PREFLIGHT_REFUSED : r.refused }); return 2; }
    const noRecreate = flag(args, '--no-recreate');
    const { recreated } = await enableMaster({ recreate: !noRecreate, emit, requestedBy: 'cli' }); // lot B: a Master without a container throws (exit 1, said)
    emit(noRecreate ? 'CD_FILES set, configs regenerated — Masters NOT recreated (--no-recreate): recreate them to apply' : `CD_FILES set, recreated: ${recreated.join(', ') || 'none'}`);
    return 0;
  }
  if (cmd === 'disable') {
    const r = await disableRefusal(); // lot C4
    if (r) { print({ refused: r.refused }); return 2; }
    await disableMaster({ emit, requestedBy: 'cli' }); return 0;
  }
  if (cmd === 'cert-manager-recreate') { await recreateCertManager(); return 0; }
  console.error('usage: certsMaster status | import [--from f…] [--apply] | issue-missing [--max N] | enable [--no-recreate] | disable | cert-manager-recreate');
  return 1;
}

if (process.argv[1] && /certsMaster\.(ts|js)$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => prisma.$disconnect().then(() => process.exit(code)), (e) => { console.error((e as Error).message); process.exit(1); });
}
