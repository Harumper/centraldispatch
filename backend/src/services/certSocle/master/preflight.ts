// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — may the Master switch to CD's certificates? Only when the issuer is
 * on (renewal) AND every name of its perimeter is covered by a served (valid, CENTRAL, current
 * directory) certificate: otherwise those hosts would lose TLS at the switch.
 */
import { issuerEnabled, acmeDirectory, isProductionDirectory } from '../certDirectory.js';
import { masterPerimeterPlan } from '../certPlanner.js';
import { covers, servedRows } from './certFiles.js';

export interface Preflight { ok: boolean; issuerOn: boolean; directory: string; production: boolean; required: number; served: number; uncovered: string[]; expiringSoon: string[] }

export async function masterFilesPreflight(now: Date = new Date()): Promise<Preflight> {
  const served = await servedRows(now);
  const required = (await masterPerimeterPlan()).flatMap((p) => p.names);
  const uncovered = [...new Set(required.filter((n) => !served.some((s) => covers(s.names, n))))].sort();
  const issuerOn = issuerEnabled();
  const directory = acmeDirectory();
  return {
    ok: issuerOn && uncovered.length === 0, issuerOn, directory, production: isProductionDirectory(directory),
    required: required.length, served: served.length, uncovered,
    expiringSoon: served.filter((s) => s.notAfter.getTime() - now.getTime() < 30 * 86_400_000).map((s) => s.nameKey),
  };
}
