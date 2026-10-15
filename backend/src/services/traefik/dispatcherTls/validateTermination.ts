// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — may this domain end its TLS on its Dispatcher? Checked on the EFFECTIVE values (the
 * update's, else the stored ones). Blocking: not served by a Dispatcher behind a Master, a WAF in
 * front of it (a passthrough would bypass it), no certificate, CENTRAL custody without the
 * certificate socle. Lot C2, blocking too:
 *  - CENTRAL + HTTP_PER_HOST: CD would answer HTTP-01 while the Master hands the challenge path to
 *    the Dispatcher — the certificate would never be obtained;
 *  - HTTP-01 by the Dispatcher while the Master answers HTTP-01 itself (its own HTTP-01 resolver
 *    swallows every challenge on :80) — was a warning; the reverse guard (http01Guard.ts) keeps it
 *    true when the MASTER side changes later;
 *  - Let's Encrypt STAGING where production is expected (the directory guard of lot C1).
 */
import prisma from '../../../config/database.js';
import { issuerEnabled } from '../../certSocle/certDirectory.js';
import { stagingWhereProductionExpected } from '../../certSocle/directoryGuard.js';
import { brokerAvailable } from './termination.js';
import { masterAnswersHttp01 } from './http01Guard.js';

export interface TerminatingInstance { role: string; parentId: string | null; wafEnabled: boolean }
/** `instance`: judge against this (target) state of the serving instance instead of the stored one — Track 1 lot 2-bis. */
export interface TerminationInput { tlsTermination: string; dispatcherCustody: string; traefikId: string | null; certificateType: string; certMode: string; domainId?: string; instance?: TerminatingInstance }
export type TerminationCheck = { ok: true; warning?: string } | { ok: false; error: string };

/**
 * A per-host domain handed to its Dispatcher: while the Master still terminates it (the handover), the
 * Master's own HTTP-01 resolver serves it — and swallows the Dispatcher's challenges. Only possible in
 * files mode, or when the domain is already wished AND active at the Dispatcher (a re-save).
 */
async function selfPerHostDuringHandover(input: TerminationInput): Promise<boolean> {
  if (input.certMode !== 'HTTP_PER_HOST') return false;
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  if (s?.masterTlsSource === 'CD_FILES') return false;
  const stored = input.domainId ? await prisma.domain.findUnique({ where: { id: input.domainId }, select: { tlsTermination: true, tlsTerminationActive: true } }) : null;
  return !(stored?.tlsTermination === 'DISPATCHER' && stored.tlsTerminationActive === 'DISPATCHER');
}

export async function validateTermination(input: TerminationInput): Promise<TerminationCheck> {
  if (input.tlsTermination !== 'DISPATCHER') return { ok: true };
  const instance = input.instance ?? (input.traefikId
    ? await prisma.traefikInstance.findUnique({ where: { id: input.traefikId }, select: { role: true, parentId: true, wafEnabled: true } })
    : null);
  if (!instance || instance.role !== 'DISPATCHER' || !instance.parentId) return { ok: false, error: 'Only a domain served by a Dispatcher behind a Master can terminate its TLS there' };
  if (instance.wafEnabled) return { ok: false, error: 'This Dispatcher is behind a WAF: a TLS passthrough would bypass it — keep the termination on the Master' };
  if (input.certificateType === 'NONE') return { ok: false, error: 'A domain without certificate cannot terminate its TLS on the Dispatcher' };
  const staging = await stagingWhereProductionExpected();
  if (staging) return { ok: false, error: `The Dispatcher would get Let's Encrypt STAGING certificates: ${staging}` };
  if (input.dispatcherCustody === 'CENTRAL') {
    if (!issuerEnabled()) return { ok: false, error: 'CENTRAL custody needs the certificate socle (EXP02_WILDCARD_ISSUER=1)' };
    if (input.certMode === 'HTTP_PER_HOST') return { ok: false, error: 'CENTRAL custody needs DNS-01 (DNS_WILDCARD): with HTTP-01 the challenge would reach the Dispatcher, not CD' };
    return { ok: true };
  }
  const http01 = input.certMode === 'HTTP_PER_HOST' || !brokerAvailable();
  if (http01 && (await selfPerHostDuringHandover(input) || await masterAnswersHttp01(instance.parentId, input.domainId))) {
    return { ok: false, error: 'HTTP-01 by the Dispatcher is impossible here: the Master has its own HTTP-01 resolver and answers every challenge on :80 first — use the broker (DNS-01), CENTRAL custody, or a Master in files mode' };
  }
  return { ok: true };
}
