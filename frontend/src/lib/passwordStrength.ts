// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Front-side echo of backend/src/utils/password.ts: minimum length, no composition rules,
 * obvious patterns refused. The server remains the authority; this only gives instant feedback.
 */
export const MIN_PASSWORD_LENGTH = 12;

/** Most common ≥12-char passwords (subset of the server blocklist), lower-cased. */
const BLOCKLIST = new Set(['password1234', 'password12345', 'password123456', 'administrator', 'qwertyuiopas', 'qwerty123456', '123456789012', '1234567890123', '12345678901234', 'abcdefghijkl', 'iloveyou1234', 'letmein12345', 'welcome12345', 'changeme1234', 'centraldispatch', 'traefikmanager']);

const CORE_WORDS = ['password', 'passw0rd', 'qwerty', 'admin', 'administrator', 'letmein', 'welcome', 'iloveyou', 'changeme', 'centraldispatch', 'traefik', 'secret', 'default', 'emergency'];

function isSequential(value: string): boolean {
  if (value.length < 2) return false;
  const step = value.charCodeAt(1) - value.charCodeAt(0);
  if (Math.abs(step) !== 1) return false;
  for (let i = 1; i < value.length; i++) if (value.charCodeAt(i) - value.charCodeAt(i - 1) !== step) return false;
  return true;
}

/** 'short' | 'weak' | null (acceptable). */
export function passwordProblem(password: string): 'short' | 'weak' | null {
  if (password.length < MIN_PASSWORD_LENGTH) return 'short';
  const lower = password.toLowerCase();
  if (BLOCKLIST.has(lower) || /^(.)\1+$/.test(lower) || isSequential(lower)) return 'weak';
  const letters = lower.replace(/[^a-z]/g, '');
  if (letters.length > 0 && CORE_WORDS.includes(letters)) return 'weak';
  return null;
}
