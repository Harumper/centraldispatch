// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** P1 v2-c — the rows of an operator's backend grants form, and their rule (the API validates the same). PURE. */
import type { BackendGrant, BackendGrantInput, BackendAccessMode } from './delegationApi';

export interface GrantRow { backendId: string; name: string; host: string; hostIsName: boolean; mode: BackendAccessMode; portStart: string; portEnd: string }
export const MODES: BackendAccessMode[] = ['LOCKED', 'PORT_SCOPED', 'FULL'];

export const toRow = (g: BackendGrant): GrantRow => ({ ...g, portStart: g.portStart?.toString() ?? '', portEnd: g.portEnd?.toString() ?? '' });

/** The error key of a row (delegation:backendGrants.*), or null: port-scoped needs a range, locked none, both ends, start ≤ end. */
export function rowError(r: GrantRow): string | null {
  const s = r.portStart.trim(); const e = r.portEnd.trim();
  const valid = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 65535;
  if (r.mode === 'LOCKED') return null;
  if (!s && !e) return r.mode === 'PORT_SCOPED' ? 'rangeRequired' : null;
  if (!valid(s) || !valid(e)) return 'rangeBoth';
  return Number(s) > Number(e) ? 'rangeOrder' : null;
}

export const toInput = (r: GrantRow): BackendGrantInput => (r.mode === 'LOCKED' || (!r.portStart.trim() && !r.portEnd.trim())
  ? { backendId: r.backendId, mode: r.mode }
  : { backendId: r.backendId, mode: r.mode, portStart: Number(r.portStart), portEnd: Number(r.portEnd) });
