// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Minimal IPv4 CIDR arithmetic for the VPN range (no dependency). */

export interface Cidr { network: number; prefix: number }

function ipToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = n * 256 + Number(p);
  }
  return n;
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
}

function maskOf(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

/** "10.88.0.0/16" → normalized network; null when malformed. */
export function parseCidr(cidr: string): Cidr | null {
  const [ip, len] = cidr.trim().split('/');
  const addr = ipToInt(ip ?? '');
  const prefix = Number(len);
  if (addr === null || !/^\d{1,2}$/.test(len ?? '') || prefix > 32) return null;
  return { network: (addr & maskOf(prefix)) >>> 0, prefix };
}

export function formatCidr(c: Cidr): string {
  return `${intToIp(c.network)}/${c.prefix}`;
}

/** Two ranges overlap when either contains the other's network address. */
export function overlaps(a: Cidr, b: Cidr): boolean {
  const p = Math.min(a.prefix, b.prefix);
  const m = maskOf(p);
  return ((a.network & m) >>> 0) === ((b.network & m) >>> 0);
}

/** The CD node takes the first usable address, as a Nebula "ip/prefix" (e.g. 10.88.0.1/16). */
export function cdNodeAddress(c: Cidr): string {
  return `${intToIp(c.network + 1)}/${c.prefix}`;
}

/** Is the range usable for the VPN: RFC1918, between /8 and /24, not CGNAT (100.64/10)? */
export function vpnRangeProblem(c: Cidr): 'prefix' | 'notPrivate' | 'cgnat' | null {
  if (c.prefix < 8 || c.prefix > 24) return 'prefix';
  if (overlaps(c, parseCidr('100.64.0.0/10')!)) return 'cgnat';
  const privateRanges = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'].map((r) => parseCidr(r)!);
  const inside = privateRanges.some((r) => r.prefix <= c.prefix && overlaps(r, c));
  return inside ? null : 'notPrivate';
}

export function ipToNumber(ip: string): number | null {
  return ipToInt(ip);
}

/**
 * Lowest free host address of the range for a new machine: skips the network address,
 * the CD node (first address), the broadcast address and every address ever handed out
 * (REVOKED machines keep theirs while they are listed — an address is never ambiguous).
 */
export function allocateHostIp(range: Cidr, used: string[]): string | null {
  const taken = new Set(used.map((ip) => ipToInt(ip)));
  const last = range.network + 2 ** (32 - range.prefix) - 1;
  for (let n = range.network + 2; n < last; n++) if (!taken.has(n)) return intToIp(n);
  return null;
}

/**
 * Pending pool: the last addresses of the range (before broadcast) are reserved for throwaway
 * identities — up to 64, a quarter of a small range — and never handed to a real machine.
 */
export function pendingPool(range: Cidr): { first: number; last: number } {
  const size = 2 ** (32 - range.prefix);
  const count = Math.max(1, Math.min(64, Math.floor(size / 4)));
  const last = range.network + size - 2;
  return { first: last - count + 1, last };
}

export function pendingPoolIps(range: Cidr): string[] {
  const { first, last } = pendingPool(range);
  const out: string[] = [];
  for (let n = first; n <= last; n++) out.push(intToIp(n));
  return out;
}

export function inPendingPool(range: Cidr, ip: string): boolean {
  const n = ipToNumber(ip);
  const { first, last } = pendingPool(range);
  return n !== null && n >= first && n <= last;
}
