// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The guarded switch of the Master to CD's certificates (certificate socle, lot 2 — runbook in
 * docs/design/ha-certs.md). Run inside the API container:
 *   node dist/cli/certsMaster.js <command>      (dev: npx tsx src/cli/certsMaster.ts <command>)
 *   status                         mode, issuer, directory, coverage of the Master's perimeter
 *   import [--from f.json…] [--apply]   import acme*.json WITHOUT re-issuing (dry run by default)
 *   issue-missing [--max N]        issue what no certificate covers yet
 *   enable                         → CD_FILES, refused unless the preflight passes; then recreate the Master
 *   disable                        → TRAEFIK_ACME (rollback: acme.json is never deleted); then recreate the Master
 */
import prisma from '../config/database.js';
import traefikService from '../services/traefikService.js';
import { masterFilesPreflight } from '../services/certSocle/master/preflight.js';
import { importAcmeFiles, masterAcmeFiles } from '../services/certSocle/master/acmeImport.js';
import { issueMissing } from '../services/certSocle/certPlanner.js';
import { ensureAcmeChannel } from '../services/certSocle/master/acmeChannel.js';
import { loadEeModule } from '../eeRegistry.js';
import { isDelegationEnabled } from '../utils/features.js';

const print = (o: unknown) => console.log(JSON.stringify(o, null, 2));
const flag = (args: string[], name: string) => args.includes(name);
const values = (args: string[], name: string) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));

async function setMode(mode: 'CD_FILES' | 'TRAEFIK_ACME') {
  await prisma.appSettings.update({ where: { id: 'default' }, data: { masterTlsSource: mode } });
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { id: true, name: true, containerName: true } });
  for (const m of masters) {
    if (mode === 'CD_FILES') await ensureAcmeChannel(m);
    await traefikService.generateConfig(m.id); // tls.yml first, then generated.yml (routers), then traefik.yml
    console.log(`[certs-master] ${m.name}: config regenerated (${mode}) — the running Master already serves it; RECREATE it to apply the static change (resolvers, credentials, /letsencrypt).`);
  }
}

export async function main(argv: string[]): Promise<number> {
  await loadEeModule('masterHa'); // regenerated configs keep the HA bits when the edition has them
  if (isDelegationEnabled()) await loadEeModule('delegation'); // lot 5: a regenerated Dispatcher keeps its broker resolver
  const [cmd, ...args] = argv;
  if (cmd === 'status') {
    const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
    print({ masterTlsSource: s?.masterTlsSource, ...(await masterFilesPreflight()) });
    return 0;
  }
  if (cmd === 'import') {
    const files = values(args, '--from');
    print(await importAcmeFiles(files.length ? files : await masterAcmeFiles(), { apply: flag(args, '--apply') }));
    return 0;
  }
  if (cmd === 'issue-missing') {
    print(await issueMissing({ max: Number(values(args, '--max')[0] ?? 3) }));
    return 0;
  }
  if (cmd === 'enable') {
    const p = await masterFilesPreflight();
    if (!p.ok) { print({ refused: 'preflight failed — import and/or issue-missing first, with the issuer on', ...p }); return 2; }
    await setMode('CD_FILES');
    return 0;
  }
  if (cmd === 'disable') { await setMode('TRAEFIK_ACME'); return 0; }
  console.error('usage: certsMaster status | import [--from f…] [--apply] | issue-missing [--max N] | enable | disable');
  return 1;
}

if (process.argv[1] && /certsMaster\.(ts|js)$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => prisma.$disconnect().then(() => process.exit(code)), (e) => { console.error((e as Error).message); process.exit(1); });
}
