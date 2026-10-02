// SPDX-License-Identifier: AGPL-3.0-or-later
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

/**
 * OVH TXT record port. Implementations MUST refresh the zone (ovhService bundles it).
 * N.B. an order can require MULTIPLE key-authorizations under the SAME record name
 * `_acme-challenge.<zone>` — e.g. wildcard `*.example.com` + apex `example.com`
 * → 2 distinct TXT values published simultaneously (must NOT overwrite each other).
 */
export interface OvhTxtPort {
  /**
   * Publish EACH value as its own `_acme-challenge` TXT AND refresh. Each value is
   * persisted (in the store) BEFORE the OVH POST, so a crash can never leave an
   * OVH record that no cleanup knows about. Returns the created record ids (logging).
   */
  createChallengeTxt(values: string[]): Promise<{ ids: number[] }>;
  /**
   * Idempotently delete every challenge TXT this emitter is tracking — this run's
   * AND crash orphans from a prior aborted run — matched by EXACT value, then forget
   * them. NEVER a name-wide wipe: the third-party "acme" placeholder and any
   * concurrent renewal's challenge have different values and are untouched. Used
   * both at run start (drain prior orphans) and in `finally` (drain this run).
   */
  cleanup(): Promise<void>;
}

/** ACME protocol port (abstracts acme-client so the order is our own, testable code). */
export interface AcmePort {
  /** Create account + order; return one DNS-01 key-authorization TXT value PER authorization. */
  prepareOrder(): Promise<{ dnsTxtValues: string[] }>;
  /** Complete every challenge, wait for valid, finalize the CSR, return cert + key. */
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

/**
 * A challenge value counts as "propagated" only when present on EVERY authoritative
 * nameserver (Let's Encrypt may validate against any of them). Given the TXT values
 * each NS returned, return the values visible on ALL of them (the intersection). An
 * NS that errored/lagged contributes an empty set → it blocks until it catches up.
 */
export function valuesOnAllNameservers(perNameserver: string[][]): string[] {
  if (perNameserver.length === 0) return [];
  return perNameserver.reduce((acc, cur) => acc.filter(v => cur.includes(v)));
}

async function pollUntilPropagated(
  probe: PropagationProbe,
  expected: string[],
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
    // ALL expected values must be visible (both wildcard and apex TXT for a
    // dual-identifier order) before we let ACME validate.
    const missing = expected.filter(v => !seen.includes(v));
    if (missing.length === 0) {
      log(`[EXP02-EMITTER] ${expected.length} challenge TXT propagated after ${attempt} probe(s)`);
      return;
    }
    if (Date.now() >= deadline) {
      throw new Error(`${missing.length}/${expected.length} _acme-challenge TXT not propagated within ${timeoutMs}ms (bounded poll)`);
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

  // 1. ACME account + order → one TXT value per authorization (wildcard [+ apex]).
  const { dnsTxtValues } = await ports.acme.prepareOrder();
  log(`[EXP02-EMITTER] order prepared (${dnsTxtValues.length} challenge value(s))`);

  // 2. Crash-safety: drain any orphan challenge TXT tracked by a prior aborted run
  //    (matched by value; never a name-wide wipe).
  await ports.ovh.cleanup();

  // 3. Publish ALL challenge TXT (value persisted BEFORE the OVH POST → no orphan
  //    window; zone refresh bundled in the port — footgun #2 handled).
  const { ids } = await ports.ovh.createChallengeTxt(dnsTxtValues);
  log(`[EXP02-EMITTER] ${ids.length} challenge TXT created (ids=${ids.join(',')}) + zone refreshed`);

  try {
    // 4. Bounded propagation poll — ALL values visible on ALL NS BEFORE validation.
    await pollUntilPropagated(ports.probe, dnsTxtValues, timeoutMs, intervalMs, log);

    // 5. Validate every challenge + finalize + fetch cert.
    const result = await ports.acme.finalizeOrder();
    log('[EXP02-EMITTER] certificate obtained (staging, in memory)');
    return result;
  } finally {
    // 6. Cleanup on SUCCESS and FAILURE — delete every tracked TXT by value + forget.
    await ports.ovh
      .cleanup()
      .catch(e => log(`[EXP02-EMITTER] cleanup warning: ${(e as Error).message}`));
  }
}
