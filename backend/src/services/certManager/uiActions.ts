// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — the lifecycle actions the UI asks for, checked BEFORE a job is written so a refusal is
 * visible at once (the cert-manager re-checks when it runs them: same guards as the CLI):
 *  - nothing is queued for a cert-manager that is down or inert (no job « into the void »);
 *  - issuing from Let's Encrypt STAGING where production is expected is refused (lot C1, as
 *    `certsMaster issue-missing`);
 *  - the certificate check (the daily probe sweep, run by the API) runs once at a time.
 */
import { stagingWhereProductionExpected } from '../certSocle/directoryGuard.js';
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

let checking: Promise<unknown> | null = null;
/** Lot UI-2a — re-run the certificate check now (the same sweep as the scheduled one); one at a time. */
export async function recheckCertificates() {
  if (checking) throw new ActionRefused('CHECK_RUNNING', 'a certificate check is already running');
  const run = runCertSweep(); // what schedulerService.triggerCertCheck runs
  checking = run;
  try { return await run; } finally { checking = null; }
}
