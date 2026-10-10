// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — may this domain end its TLS on its Dispatcher? Checked on the EFFECTIVE values (the
 * update's, else the stored ones). Blocking: not served by a Dispatcher behind a Master, a WAF in
 * front of it (a passthrough would bypass it), no certificate, CENTRAL custody without the
 * certificate socle. Warning only: HTTP-01 by the Dispatcher while the Master has an HTTP-01
 * resolver of its own — Traefik's internal ACME router on the Master answers that path first.
 */
import prisma from '../../../config/database.js';
import { issuerEnabled } from '../../certSocle/certDirectory.js';
import { brokerAvailable } from './termination.js';

export interface TerminationInput { tlsTermination: string; dispatcherCustody: string; traefikId: string | null; certificateType: string; certMode: string }
export type TerminationCheck = { ok: true; warning?: string } | { ok: false; error: string };

async function masterAnswersHttp01(masterId: string): Promise<boolean> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, acmeChallengeType: true } });
  if (s?.masterTlsSource === 'CD_FILES') return false; // files mode: the Master declares no resolver
  if (s?.acmeChallengeType !== 'DNS') return true;
  return (await prisma.domain.count({ where: { certMode: 'HTTP_PER_HOST', traefik: { OR: [{ id: masterId }, { parentId: masterId }] } } })) > 0;
}

export async function validateTermination(input: TerminationInput): Promise<TerminationCheck> {
  if (input.tlsTermination !== 'DISPATCHER') return { ok: true };
  const instance = input.traefikId
    ? await prisma.traefikInstance.findUnique({ where: { id: input.traefikId }, select: { role: true, parentId: true, wafEnabled: true } })
    : null;
  if (!instance || instance.role !== 'DISPATCHER' || !instance.parentId) return { ok: false, error: 'Only a domain served by a Dispatcher behind a Master can terminate its TLS there' };
  if (instance.wafEnabled) return { ok: false, error: 'This Dispatcher is behind a WAF: a TLS passthrough would bypass it — keep the termination on the Master' };
  if (input.certificateType === 'NONE') return { ok: false, error: 'A domain without certificate cannot terminate its TLS on the Dispatcher' };
  if (input.dispatcherCustody === 'CENTRAL') {
    return issuerEnabled() ? { ok: true } : { ok: false, error: 'CENTRAL custody needs the certificate socle (EXP02_WILDCARD_ISSUER=1)' };
  }
  const http01 = input.certMode === 'HTTP_PER_HOST' || !brokerAvailable();
  if (http01 && await masterAnswersHttp01(instance.parentId)) {
    return { ok: true, warning: 'HTTP-01 by the Dispatcher: the Master has its own HTTP-01 resolver and answers the challenge path first — use the broker (DNS-01), CENTRAL custody, or a Master in files mode' };
  }
  return { ok: true };
}
