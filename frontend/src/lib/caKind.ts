// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot 2 (night) — which CA an ACME directory URL is (the canvas CA node). */
export function caKind(directory: string | null | undefined): 'production' | 'staging' | 'other' | 'unknown' {
  if (!directory) return 'unknown';
  if (directory.includes('acme-staging-v02.api.letsencrypt.org')) return 'staging';
  if (directory.includes('acme-v02.api.letsencrypt.org')) return 'production';
  return 'other';
}
