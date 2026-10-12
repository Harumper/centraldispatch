// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A — where the certificate socle would write the DNS-01 TXT of each name (diagnostic). In the API
 * or cert-manager container:  node dist/cli/certsLocate.js [name…] [--write-probe]
 *                              (dev: npx tsx src/cli/certsLocate.ts …)
 *   no name        every DNS-01 name of the Master's perimeter (what the socle issues / renews)
 *   default        READ ONLY: lists the provider's zones and resolves CNAMEs (public DNS) — writes nothing
 *   --write-probe  per DISTINCT target: create a random TXT, wait until every authoritative NS serves it,
 *                  withdraw it by its value — proves the provider write (what failed) WITHOUT Let's Encrypt
 * Never prints a secret: credential names only.
 */
import { randomBytes } from 'node:crypto';
import prisma from '../config/database.js';
import { buildDnsPort } from '../services/certSocle/dnsPort.js';
import { masterPerimeterPlan } from '../services/certSocle/certPlanner.js';
import { valuesOnAllNameservers } from '../services/acme/wildcardIssuer.js';
import type { TxtTarget } from '../services/certSocle/issuer.js';

const PROBE_TIMEOUT_MS = 5 * 60_000;

async function names(args: string[]): Promise<string[]> {
  const given = args.filter((a) => !a.startsWith('--'));
  if (given.length) return given;
  return [...new Set((await masterPerimeterPlan()).filter((p) => p.challenge === 'DNS01').flatMap((p) => p.names))].sort();
}

async function probe(port: Awaited<ReturnType<typeof buildDnsPort>>, target: TxtTarget): Promise<string> {
  const value = `cd-locate-probe-${randomBytes(12).toString('hex')}`;
  await port.publish(target, value);
  try {
    const deadline = Date.now() + PROBE_TIMEOUT_MS;
    for (;;) {
      const seen = valuesOnAllNameservers(await port.valuesPerNameserver(target.fqdn, target.zone).catch(() => []));
      if (seen.some((v) => v.replace(/^"|"$/g, '') === value)) return 'written, served by every authoritative NS, withdrawn';
      if (Date.now() > deadline) return `written but NOT seen on every authoritative NS within ${PROBE_TIMEOUT_MS / 60_000} min — withdrawn`;
      await new Promise((r) => setTimeout(r, 5_000));
    }
  } finally { await port.cleanupAll({ values: [value] }); }
}

export async function main(argv: string[]): Promise<number> {
  const port = await buildDnsPort();
  const creds = new Map((await prisma.dnsCredential.findMany({ select: { id: true, name: true, provider: true } })).map((c) => [c.id, `${c.name} (${c.provider})`]));
  const rows: Array<{ name: string; target?: TxtTarget; error?: string }> = [];
  for (const name of await names(argv)) {
    try { rows.push({ name, target: await port.locate(name) }); } catch (e) { rows.push({ name, error: (e as Error).message }); }
  }
  for (const r of rows) {
    console.log(r.target
      ? `${r.name.padEnd(40)} ${r.target.via.padEnd(10)} TXT ${r.target.fqdn}  zone ${r.target.zone}  credential ${creds.get(r.target.credentialId) ?? r.target.credentialId}`
      : `${r.name.padEnd(40)} NO PATH    ${r.error}`);
  }
  const targets = [...new Map(rows.filter((r) => r.target).map((r) => [`${r.target!.credentialId}|${r.target!.fqdn}`, r.target!])).values()];
  console.log(`\n${rows.length} name(s), ${rows.filter((r) => r.error).length} without a DNS-01 path, ${targets.length} distinct TXT target(s)`);
  if (argv.includes('--write-probe')) {
    for (const t of targets) console.log(`probe ${t.fqdn} (zone ${t.zone}): ${await probe(port, t).catch((e) => `FAILED — ${(e as Error).message}`)}`);
  }
  return rows.some((r) => r.error) ? 2 : 0;
}

if (process.argv[1] && /certsLocate\.(ts|js)$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => prisma.$disconnect().then(() => process.exit(code)), (e) => { console.error((e as Error).message); process.exit(1); });
}
