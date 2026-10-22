// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings — PRE-checks mirroring the server's schemas (backend/src/schemas/settings.ts), said inline before a save:
 * a forwarder (1-128 chars, at most 8), a local suffix (".lan": dot, letters, digits, dot, dash; 2-40; at most 32), an
 * IP / IP-range (CIDR prefix within the family; at least 1, at most 32), the wildcard target IP (empty or an IP), a
 * cron. The server stays the judge. The cron check is a little STRICTER than its schema (fields in range): a
 * well-formed but impossible cron is accepted there and the job is silently disabled.
 */
const V4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const V6 = /^(?=.*:)[0-9a-fA-F:.]{2,45}$/;
export const ipFamily = (v: string): 0 | 4 | 6 => (V4.test(v) ? 4 : V6.test(v) && v.split('::').length <= 2 ? 6 : 0);
export const isIp = (v: string) => ipFamily(v) !== 0;

export function isIpRange(v: string): boolean {
  const [ip, prefix, extra] = v.split('/');
  if (extra !== undefined) return false;
  const family = ipFamily(ip);
  if (family === 0) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  return Number(prefix) <= (family === 4 ? 32 : 128);
}

export const isSuffix = (v: string) => v.length >= 2 && v.length <= 40 && /^\.[a-zA-Z0-9.-]+$/.test(v);
export const isForwarder = (v: string) => v.length >= 1 && v.length <= 128;

const RANGES: Array<[number, number]> = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]]; // minute hour day-of-month month day-of-week
const NAME = /^[a-zA-Z]{3}$/; // JAN, MON…
function fieldOk(f: string, [lo, hi]: [number, number]): boolean {
  return f.split(',').every((part) => {
    const [base, step, extra] = part.split('/');
    if (extra !== undefined || (step !== undefined && !/^\d+$/.test(step))) return false;
    if (base === '*' || base === '?') return true;
    return base.split('-').every((n) => NAME.test(n) || (/^\d+$/.test(n) && Number(n) >= lo && Number(n) <= hi)) && base.split('-').length <= 2;
  });
}
/** A cron with 5 fields (or 6, seconds first), each within its range. */
export function isCron(v: string): boolean {
  const s = v.trim();
  if (s.length < 9 || s.length > 64) return false;
  const fields = s.split(/ +/);
  if (fields.length !== 5 && fields.length !== 6) return false;
  const ranges = fields.length === 6 ? [[0, 59] as [number, number], ...RANGES] : RANGES;
  return fields.every((f, i) => fieldOk(f, ranges[i]));
}
