// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — consumer credentials. lego's `httpreq` provider authenticates with HTTP Basic:
 * username = the consumer's id, password = its secret (32 random bytes, base64url). Only the secret's
 * SHA-256 is stored (a high-entropy random secret needs no slow hash); compared in constant time.
 */
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export const newSecret = (): string => randomBytes(32).toString('base64url');
export const hashSecret = (secret: string): string => createHash('sha256').update(secret, 'utf8').digest('hex');

export function secretMatches(secret: string, storedHash: string): boolean {
  const a = Buffer.from(hashSecret(secret), 'hex'); const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `Authorization: Basic …` → { user, pass }, or null when absent / malformed. */
export function parseBasic(header: string | undefined): { user: string; pass: string } | null {
  const m = /^Basic ([A-Za-z0-9+/=]+)$/.exec(header ?? '');
  if (!m) return null;
  const raw = Buffer.from(m[1], 'base64').toString('utf8');
  const i = raw.indexOf(':');
  return i > 0 ? { user: raw.slice(0, i), pass: raw.slice(i + 1) } : null;
}
