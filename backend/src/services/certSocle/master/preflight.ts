// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — may the Master switch to CD's certificates? Only when the issuer is
 * on (renewal) AND every name of its perimeter is covered by a served (valid, CENTRAL, current
 * directory) certificate: otherwise those hosts would lose TLS at the switch. Lot C1: and never onto
 * Let's Encrypt staging where production is expected (directoryGuard.ts).
 */
import { issuerEnabled, acmeDirectory, isProductionDirectory } from '../certDirectory.js';
import { masterPerimeterPlan } from '../certPlanner.js';
import { covers, servedRows } from './certFiles.js';
import { stagingWhereProductionExpected } from '../directoryGuard.js';

export interface Preflight { ok: boolean; issuerOn: boolean; directory: string; production: boolean; directoryRefused: string | null; required: number; served: number; uncovered: string[]; expiringSoon: string[] }

export async function masterFilesPreflight(now: Date = new Date()): Promise<Preflight> {
  const served = await servedRows(now);
  const required = (await masterPerimeterPlan()).flatMap((p) => p.names);
  const uncovered = [...new Set(required.filter((n) => !served.some((s) => covers(s.names, n))))].sort();
  const issuerOn = issuerEnabled();
  const directory = acmeDirectory();
  const directoryRefused = await stagingWhereProductionExpected(); // lot C1: no switch onto staging certificates in production
  return {
    ok: issuerOn && uncovered.length === 0 && !directoryRefused, issuerOn, directory, production: isProductionDirectory(directory), directoryRefused,
    required: required.length, served: served.length, uncovered,
    expiringSoon: served.filter((s) => s.notAfter.getTime() - now.getTime() < 30 * 86_400_000).map((s) => s.nameKey),
  };
}
