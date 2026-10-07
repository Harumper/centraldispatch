// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The enrollment link is fetched by the REMOTE machine: warn when it cannot work from outside
 * (a LAN-only address) or would carry the machine's key in clear (plain HTTP).
 */
export type LinkWarning = 'http' | 'privateHost';

const PRIVATE_V4 = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^127\./, /^169\.254\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];

export function linkWarnings(command: string): LinkWarning[] {
  const m = command.match(/"(https?:\/\/[^"]+)"/);
  if (!m) return [];
  let url: URL;
  try { url = new URL(m[1]); } catch { return []; }
  const host = url.hostname.toLowerCase();
  const out: LinkWarning[] = [];
  if (url.protocol === 'http:') out.push('http');
  const local = host === 'localhost' || !host.includes('.') || /\.(lan|local|home|internal|localdomain)$/.test(host) || PRIVATE_V4.some((r) => r.test(host));
  if (local) out.push('privateHost');
  return out;
}

/** Whole minutes left before the window closes (0 once expired). */
export const minutesLeft = (expiresAt: string, now = Date.now()) => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 60_000));
