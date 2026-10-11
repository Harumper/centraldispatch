// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the issuance ORDER, over injected ports (generalizes EXP-02 B2's
 * single-zone wildcard flow to any name set, any zone, DNS-01 or HTTP-01). Pure: the ACME
 * client, the DNS provider and the stores are ports, so the order and the cleanup-on-error
 * guarantees are unit-testable without the network.
 *
 * DNS-01: 1. order → one TXT value per authorization; 2. locate EVERY record's target (zone +
 * credential: direct, hub, or CNAME delegation) BEFORE writing anything — a name without a
 * DNS-01 path fails fast; 3. drain crash orphans (by exact value); 4. publish (value persisted
 * before the provider call); 5. bounded poll until every value is on every authoritative NS of
 * its zone; 6. validate + finalize; 7. cleanup on success AND failure.
 * HTTP-01: the key authorizations are put where CD's /.well-known endpoint serves them, then
 * removed on success AND failure.
 */
import { valuesOnAllNameservers } from '../acme/wildcardIssuer.js';

export type ChallengeType = 'dns-01' | 'http-01';

/** One authorization's challenge: for dns-01 `keyAuthorization` is the TXT value (digest). */
export interface OrderChallenge { identifier: string; type: ChallengeType; token: string; keyAuthorization: string }

export interface AcmeOrderPort {
  prepare(names: string[], type: ChallengeType): Promise<OrderChallenge[]>;
  /** Complete every challenge, wait for valid, finalize the CSR; returns the chain + its private key. */
  finalize(): Promise<{ certificate: string; privateKey: string }>;
}

/** Where a DNS-01 TXT goes. `fqdn` differs from the challenge record when it is CNAME-delegated. */
export interface TxtTarget { record: string; fqdn: string; zone: string; credentialId: string; via: 'direct' | 'hub' | 'delegation' }

export interface Dns01Port {
  locate(identifier: string): Promise<TxtTarget>;
  /** Persist (crash-safety) THEN create the TXT. */
  publish(target: TxtTarget, value: string): Promise<void>;
  /**
   * Delete TXT this socle tracks, by exact value, then forget them. `values`: only those (this run's);
   * `olderThanMs`: only crash orphans older than that — never another run's in-flight value. Never
   * throws for one row: an orphan whose credential is gone is forgotten, a transient provider error
   * keeps the row for the next run.
   */
  cleanupAll(opts?: { values?: string[]; olderThanMs?: number }): Promise<void>;
  /** TXT values of `fqdn` as answered by each authoritative NS of `zone`. */
  valuesPerNameserver(fqdn: string, zone: string): Promise<string[][]>;
}

export interface Http01Port {
  put(token: string, keyAuthorization: string): Promise<void>;
  remove(token: string): Promise<void>;
}

export interface IssueOptions { names: string[]; challenge: ChallengeType; pollTimeoutMs?: number; pollIntervalMs?: number; log?: (m: string) => void }
export interface IssuerPorts { acme: AcmeOrderPort; dns?: Dns01Port; http?: Http01Port; sleep?: (ms: number) => Promise<void> }

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A challenge row older than this is a crash orphan (no issuance waits that long: propagation ≤ 3 min). */
export const ORPHAN_AGE_MS = 30 * 60_000;

async function waitPropagated(dns: Dns01Port, published: Array<{ target: TxtTarget; value: string }>, o: Required<Pick<IssueOptions, 'pollTimeoutMs' | 'pollIntervalMs'>>, sleep: (ms: number) => Promise<void>, log: (m: string) => void): Promise<void> {
  const deadline = Date.now() + o.pollTimeoutMs;
  for (let attempt = 1; ; attempt++) {
    const missing: string[] = [];
    for (const { target, value } of published) {
      const seen = await dns.valuesPerNameserver(target.fqdn, target.zone).then(valuesOnAllNameservers, () => [] as string[]);
      if (!seen.includes(value)) missing.push(target.fqdn);
    }
    if (missing.length === 0) { log(`[Certs] ${published.length} challenge TXT propagated (${attempt} probe(s))`); return; }
    if (Date.now() >= deadline) throw new Error(`challenge TXT not propagated within ${o.pollTimeoutMs} ms on: ${[...new Set(missing)].join(', ')}`);
    await sleep(Math.min(o.pollIntervalMs * attempt, 30_000));
  }
}

async function issueDns01(ports: IssuerPorts, dns: Dns01Port, o: IssueOptions, log: (m: string) => void) {
  const challenges = await ports.acme.prepare(o.names, 'dns-01');
  const published: Array<{ target: TxtTarget; value: string }> = [];
  for (const c of challenges) published.push({ target: await dns.locate(c.identifier), value: c.keyAuthorization }); // fail fast, nothing written yet
  // crash orphans only, and never fatal: a stale row must not block this issuance (lot C1)
  await dns.cleanupAll({ olderThanMs: ORPHAN_AGE_MS }).catch((e) => log(`[Certs] orphan challenge cleanup warning: ${(e as Error).message}`));
  try {
    for (const p of published) await dns.publish(p.target, p.value);
    log(`[Certs] ${published.length} challenge TXT published (${published.map((p) => `${p.target.fqdn} via ${p.target.via}`).join(', ')})`);
    await waitPropagated(dns, published, { pollTimeoutMs: o.pollTimeoutMs ?? 180_000, pollIntervalMs: o.pollIntervalMs ?? 5_000 }, ports.sleep ?? realSleep, log);
    return await ports.acme.finalize();
  } finally {
    await dns.cleanupAll({ values: published.map((p) => p.value) }).catch((e) => log(`[Certs] challenge cleanup warning: ${(e as Error).message}`));
  }
}

async function issueHttp01(ports: IssuerPorts, http: Http01Port, o: IssueOptions, log: (m: string) => void) {
  const challenges = await ports.acme.prepare(o.names, 'http-01');
  try {
    for (const c of challenges) await http.put(c.token, c.keyAuthorization);
    log(`[Certs] ${challenges.length} HTTP-01 key authorization(s) served`);
    return await ports.acme.finalize();
  } finally {
    for (const c of challenges) await http.remove(c.token).catch((e) => log(`[Certs] HTTP-01 cleanup warning: ${(e as Error).message}`));
  }
}

/** One issuance; returns the chain and its private key, in memory (the caller stores them). */
export async function issueCertificate(ports: IssuerPorts, o: IssueOptions): Promise<{ certificate: string; privateKey: string }> {
  const log = o.log ?? (() => {});
  if (o.challenge === 'dns-01') {
    if (!ports.dns) throw new Error('DNS-01 issuance needs a DNS port');
    return issueDns01(ports, ports.dns, o, log);
  }
  if (!ports.http) throw new Error('HTTP-01 issuance needs an HTTP port');
  return issueHttp01(ports, ports.http, o, log);
}
