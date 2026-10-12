// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — the lifecycle actions the UI asks for, checked BEFORE a job is written so a refusal is
 * visible at once (the cert-manager re-checks when it runs them: same guards as the CLI):
 *  - nothing is queued for a cert-manager that is down or inert (no job « into the void »);
 *  - issuing from Let's Encrypt STAGING where production is expected is refused (lot C1, as
 *    `certsMaster issue-missing`);
 *  - an issuance from the UI is CD's own (CENTRAL, no consumer) and only for names of CD's domains;
 *  - the certificate check (the daily probe sweep, run by the API) runs once at a time.
 */
import { normalizeNames, CertNameError } from '../certSocle/certNames.js';
import { stagingWhereProductionExpected } from '../certSocle/directoryGuard.js';
import { allDomainNames, outsideOf } from '../certSocle/domainOwnership.js';
import { runCertSweep } from '../scheduler/certSweep.js';
import { certManagerState } from './certJobs.js';

export class ActionRefused extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 409) { super(message); }
}

/** The cert-manager must be beating to run a job — and active (issuer on) to run an issuing one. */
export async function assertEngineReady(issuing = true): Promise<void> {
  const { alive, state } = await certManagerState();
  if (!alive) throw new ActionRefused('CERT_MANAGER_DOWN', 'the cert-manager (cd-certs) is not beating: the job would never run — check docker logs cd-certs');
  if (issuing && !state?.active) throw new ActionRefused('CERT_MANAGER_INERT', 'the cert-manager is inert (EXP02_WILDCARD_ISSUER is not 1): it issues nothing');
}

export async function assertDirectoryAllowed(): Promise<void> {
  const refused = await stagingWhereProductionExpected(); // lot C1
  if (refused) throw new ActionRefused('STAGING_REFUSED', refused);
}

/** An ISSUE job's payload from the UI: CD's own certificate, names of CD's domains only. */
export async function prepareIssue(input: { names: string[]; challenge?: 'DNS01' | 'HTTP01' }) {
  let names: string[];
  try { names = normalizeNames(input.names); } catch (e) {
    if (e instanceof CertNameError) throw new ActionRefused('INVALID_NAMES', e.message, 400);
    throw e;
  }
  const challenge = input.challenge ?? 'DNS01';
  if (challenge === 'HTTP01' && names.some((n) => n.startsWith('*.'))) throw new ActionRefused('WILDCARD_NEEDS_DNS01', 'a wildcard can only be validated over DNS-01', 400);
  const all = await allDomainNames();
  const foreign = outsideOf(names, all, all);
  if (foreign.length) throw new ActionRefused('NOT_A_CD_DOMAIN', `not under a CentralDispatch domain: ${foreign.join(', ')}`, 400);
  await assertDirectoryAllowed();
  return { names, challenge, custody: 'CENTRAL' as const, consumerId: null };
}

let checking: Promise<unknown> | null = null;
/** Lot UI-2a — re-run the certificate check now (the same sweep as the scheduled one); one at a time. */
export async function recheckCertificates() {
  if (checking) throw new ActionRefused('CHECK_RUNNING', 'a certificate check is already running');
  const run = runCertSweep(); // what schedulerService.triggerCertCheck runs
  checking = run;
  try { return await run; } finally { checking = null; }
}
