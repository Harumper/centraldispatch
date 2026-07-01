/**
 * EXP02-ACME / EXP02-EMITTER — backend wildcard ACME issuer (DNS-01 over OVH).
 *
 * Phase B1: this module EXISTS and is fully unit-tested, but is INERT — no prod
 * path calls it, the flag is OFF by default, the Let's Encrypt target is STAGING,
 * and NOTHING is written to /certs (that is B3). It stops at "certificate obtained
 * (in memory), proven by test".
 *
 * This file is the PURE orchestration: it takes injected ports (OVH TXT writer,
 * ACME client, DNS propagation probe) so the DNS-01 cycle ORDER and the
 * cleanup-on-error path are testable without acme-client, ovhService or the
 * network. The live ports live in wildcardIssuerPorts.ts (B2 wiring).
 *
 * DNS-01 cycle (the C3 footguns, non-negotiable order):
 *   1. ACME account+order → the TXT value to publish.
 *   2. Crash-safety: purge any orphan _acme-challenge TXT before creating a fresh one.
 *   3. Create the TXT — the OVH zone REFRESH is bundled inside the port (ovhService
 *      .createDnsRecord already POSTs /domain/zone/{zone}/refresh, ovhService.ts:140),
 *      so the emitter never "POSTs and hopes".
 *   4. Poll propagation (bounded timeout + backoff) BEFORE asking ACME to validate.
 *   5. Validate + finalize + fetch cert.
 *   6. Cleanup: delete the TXT (+ refresh, bundled) on SUCCESS AND on FAILURE.
 */

/** OFF by default. No prod path reads this in B1; kept as the B2/B3 activation gate. */
export const WILDCARD_ISSUER_ENABLED = process.env.EXP02_WILDCARD_ISSUER === '1';

/** Default target = Let's Encrypt STAGING. Prod directory is opted into only at B3. */
export const LETSENCRYPT_STAGING_DIRECTORY = 'https://acme-staging-v02.api.letsencrypt.org/directory';

/** OVH TXT record port. Implementations MUST refresh the zone (ovhService bundles it). */
export interface OvhTxtPort {
  /** Create the `_acme-challenge` TXT with `value` AND refresh the zone. Returns the record id. */
  createChallengeTxt(value: string): Promise<{ id: number }>;
  /** Delete a TXT record by id AND refresh the zone. Idempotent (missing id = no-op). */
  deleteChallengeTxt(id: number): Promise<void>;
  /** Delete ALL existing `_acme-challenge` TXT records (crash-safety before create). */
  purgeChallengeTxt(): Promise<void>;
}

/** ACME protocol port (abstracts acme-client so the order is our own, testable code). */
export interface AcmePort {
  /** Create account + order for the wildcard; return the DNS-01 key-authorization TXT value. */
  prepareOrder(): Promise<{ dnsTxtValue: string }>;
  /** Notify the challenge is ready, wait for valid, finalize the CSR, return cert + key. */
  finalizeOrder(): Promise<{ certificate: string; privateKey: string }>;
}

/** DNS propagation probe against a public resolver. */
export interface PropagationProbe {
  /** Resolve TXT for `_acme-challenge.<zone>` and return the flattened values seen. */
  resolveChallengeTxt(): Promise<string[]>;
}

export interface IssueWildcardOptions {
  pollTimeoutMs?: number;
  pollIntervalMs?: number;
  logger?: (message: string) => void;
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

async function pollUntilPropagated(
  probe: PropagationProbe,
  expected: string,
  timeoutMs: number,
  intervalMs: number,
  log: (m: string) => void,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  for (;;) {
    let seen: string[] = [];
    try {
      seen = await probe.resolveChallengeTxt();
    } catch {
      // NXDOMAIN / SERVFAIL while the record propagates — treated as "not yet".
    }
    if (seen.includes(expected)) {
      log(`[EXP02-EMITTER] TXT propagated after ${attempt} probe(s)`);
      return;
    }
    if (Date.now() >= deadline) {
      throw new Error(`_acme-challenge TXT not propagated within ${timeoutMs}ms (bounded poll)`);
    }
    attempt++;
    await sleep(Math.min(intervalMs * attempt, 30_000)); // linear backoff, capped at 30s
  }
}

/**
 * Run one wildcard DNS-01 issuance over the injected ports. Returns the cert+key
 * in memory (B1 does NOT persist them). Guarantees: the TXT is always cleaned up
 * (finally), and the zone is never left with an orphan challenge record.
 */
export async function issueWildcard(
  ports: { ovh: OvhTxtPort; acme: AcmePort; probe: PropagationProbe },
  opts: IssueWildcardOptions = {},
): Promise<{ certificate: string; privateKey: string }> {
  const log = opts.logger ?? (() => {});
  const timeoutMs = opts.pollTimeoutMs ?? 120_000;
  const intervalMs = opts.pollIntervalMs ?? 5_000;

  // 1. ACME account + order → the TXT value to publish.
  const { dnsTxtValue } = await ports.acme.prepareOrder();
  log('[EXP02-EMITTER] order prepared');

  // 2. Crash-safety: drop any orphan _acme-challenge TXT left by a prior aborted run.
  await ports.ovh.purgeChallengeTxt();

  // 3. Create the TXT (zone refresh bundled in the port — footgun #2 handled).
  const rec = await ports.ovh.createChallengeTxt(dnsTxtValue);
  log(`[EXP02-EMITTER] challenge TXT created (id=${rec.id}) + zone refreshed`);

  try {
    // 4. Bounded propagation poll BEFORE validation (no POST-and-hope).
    await pollUntilPropagated(ports.probe, dnsTxtValue, timeoutMs, intervalMs, log);

    // 5. Validate + finalize + fetch cert.
    const result = await ports.acme.finalizeOrder();
    log('[EXP02-EMITTER] certificate obtained (staging, in memory)');
    return result;
  } finally {
    // 6. Cleanup on SUCCESS and FAILURE — never leave an orphan challenge TXT.
    await ports.ovh
      .deleteChallengeTxt(rec.id)
      .catch(e => log(`[EXP02-EMITTER] cleanup warning: ${(e as Error).message}`));
  }
}
