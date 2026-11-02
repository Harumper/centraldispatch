// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot R5 — a Dispatcher's custody is DEDUCED from the domain's certificate mode, never chosen: the cert broker is gone
 * (lot R3), so the only way a Dispatcher gets a WILDCARD certificate is CD issuing it (CENTRAL, DNS-01 by cd-certs, the
 * files in its /certs), and a per-host domain is issued by the Dispatcher itself (ISOLATED, its own HTTP-01 — CENTRAL
 * is refused there). It closes the « wildcard without broker » hole: DNS_WILDCARD + ISOLATED fell back to HTTP-01, a
 * wildcard route never got a certificate. A guard SEPARATE from the termination checks (validateTermination and
 * custodyDecision are not touched): the domain update applies it BEFORE them, only while the wish is DISPATCHER.
 */

export type CustodyValue = 'ISOLATED' | 'CENTRAL';

/** The custody a Dispatcher-terminated domain gets for its certificate mode. */
export const deducedCustody = (certMode: string): CustodyValue => (certMode === 'HTTP_PER_HOST' ? 'ISOLATED' : 'CENTRAL');

export type CustodyByMode = { ok: true; custody?: CustodyValue } | { ok: false; error: string; code: 'CUSTODY_DEDUCED' };

/**
 * `custody`: what to store (undefined: not a Dispatcher wish — the existing rule applies). A requested custody that
 * contradicts the mode is refused by name (a stale client still sending the former choice).
 */
export function custodyByMode(input: { tlsTermination: string; certMode: string; requested?: string | null }): CustodyByMode {
  if (input.tlsTermination !== 'DISPATCHER') return { ok: true };
  const custody = deducedCustody(input.certMode);
  if (input.requested && input.requested !== custody) {
    return { ok: false, code: 'CUSTODY_DEDUCED', error: `The custody follows the certificate mode: ${input.certMode} on a Dispatcher means ${custody} (asked: ${input.requested})` };
  }
  return { ok: true, custody };
}
