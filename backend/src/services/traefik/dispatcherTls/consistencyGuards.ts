// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 1 lot 2 — never "database ≠ reality" in silence. The generator neutralizes some combinations
 * (a WAF wins over a Dispatcher termination, a custody without a Dispatcher termination is ignored);
 * these guards refuse them at the door instead, so what is stored is what runs.
 */
import prisma from '../../../config/database.js';

export interface WafEnableRefusal { error: string; code: 'WAF_TERMINATION_CONFLICT'; domains: string[] }

/**
 * Enabling a WAF on a Dispatcher that terminates (or is handing over) domains itself: the WAF sits on
 * plain HTTP between the Master and the Dispatcher — a TLS passthrough would bypass it, so the
 * generator would silently take the termination back to the Master. Refuse, naming the domains.
 * The reverse direction is validateTermination's ("This Dispatcher is behind a WAF").
 */
export async function wafEnableRefusal(instanceId: string): Promise<WafEnableRefusal | null> {
  const rows = await prisma.domain.findMany({
    where: { traefikId: instanceId, OR: [{ tlsTermination: 'DISPATCHER' }, { tlsTerminationActive: 'DISPATCHER' }] },
    select: { name: true },
    orderBy: { name: 'asc' },
  });
  if (!rows.length) return null;
  const domains = rows.map((r) => r.name);
  return {
    error: `This Dispatcher terminates the TLS of ${domains.join(', ')}: a WAF would be bypassed by the passthrough — move their termination back to the Master first`,
    code: 'WAF_TERMINATION_CONFLICT',
    domains,
  };
}

interface CustodyInput { tlsTermination: string; tlsTerminationActive: string; requested: string | undefined; stored: string }

/**
 * The custody only matters while the Dispatcher terminates the domain — wished OR still active (a
 * handover back to the Master keeps using it until the switch). With both on the Master it has no
 * effect: an explicit CENTRAL is refused, anything else is stored as the default ISOLATED — no
 * phantom value in the database.
 */
export function custodyDecision({ tlsTermination, tlsTerminationActive, requested, stored }: CustodyInput): { ok: true; custody: string } | { ok: false; error: string } {
  const matters = tlsTermination === 'DISPATCHER' || tlsTerminationActive === 'DISPATCHER';
  if (matters) return { ok: true, custody: requested ?? stored };
  if (requested === 'CENTRAL') return { ok: false, error: 'The custody only applies to a domain whose TLS ends on its Dispatcher — with the termination on the Master, CENTRAL has no effect' };
  return { ok: true, custody: 'ISOLATED' };
}
