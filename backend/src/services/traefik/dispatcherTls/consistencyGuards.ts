// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 1 lot 2 — never "database ≠ reality" in silence. The generator neutralizes some combinations
 * (a WAF wins over a Dispatcher termination, a custody without a Dispatcher termination is ignored);
 * these guards refuse them at the door instead, so what is stored is what runs.
 */
import prisma from '../../../config/database.js';
import { validateTermination, type TerminatingInstance } from './validateTermination.js';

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

export interface RoleChangeRefusal { error: string; code: 'DISPATCHER_ROLE_TERMINATION_CONFLICT'; domains: Array<{ name: string; reason: string }> }

/**
 * Track 1 lot 2-bis — a role / parent change of an instance (detached from its Master, turned into a Master…):
 * every domain wished at the Dispatcher there is re-validated against the TARGET instance state. One would
 * become ineligible → refuse, naming them; never an automatic fallback to the Master (the generator's silent
 * neutralization this guard replaces).
 */
export async function roleChangeRefusal(instanceId: string, target: TerminatingInstance): Promise<RoleChangeRefusal | null> {
  const rows = await prisma.domain.findMany({
    where: { traefikId: instanceId, tlsTermination: 'DISPATCHER' },
    select: { id: true, name: true, tlsTermination: true, dispatcherCustody: true, certificateType: true, certMode: true },
    orderBy: { name: 'asc' },
  });
  const domains: Array<{ name: string; reason: string }> = [];
  for (const d of rows) {
    const check = await validateTermination({ ...d, traefikId: instanceId, domainId: d.id, instance: target });
    if (!check.ok) domains.push({ name: d.name, reason: check.error });
  }
  if (!domains.length) return null;
  return {
    error: `This change would break the TLS termination of ${domains.map((d) => d.name).join(', ')} on this Dispatcher — move their termination back to the Master first`,
    code: 'DISPATCHER_ROLE_TERMINATION_CONFLICT',
    domains,
  };
}

interface SkipVerifyInput { requested: boolean | undefined; stored: boolean; protocols: string[] }

/**
 * Track 1 lot 2-bis — insecureSkipVerify only acts on https backends. With AT LEAST one https backend it is
 * meaningful and untouched (one flag per service). With none: an explicit `true` is refused, anything else is
 * stored false — a dead skip-verify is never remembered, so a backend turned https later starts verified.
 */
export function skipVerifyDecision({ requested, stored, protocols }: SkipVerifyInput): { ok: true; value: boolean } | { ok: false; error: string } {
  if (protocols.some((p) => p.toLowerCase() === 'https')) return { ok: true, value: requested ?? stored };
  if (requested === true) return { ok: false, error: 'insecureSkipVerify only applies to https backends — no backend of this service is https' };
  return { ok: true, value: false };
}

/** After a junction change (protocol edited, junction removed): the same rule on the stored service. */
export async function normalizeSkipVerify(serviceId: string): Promise<boolean> {
  const s = await prisma.service.findUnique({ where: { id: serviceId }, select: { insecureSkipVerify: true, backends: { select: { protocol: true } } } });
  if (!s?.insecureSkipVerify) return false;
  const decision = skipVerifyDecision({ requested: undefined, stored: true, protocols: s.backends.map((b) => b.protocol) });
  if (decision.ok && decision.value) return false;
  await prisma.service.update({ where: { id: serviceId }, data: { insecureSkipVerify: false } });
  console.log(`[ConsistencyGuards] service ${serviceId}: no https backend left — insecureSkipVerify reset to false`);
  return true;
}
