// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * T4 — the tone of a domain's single lock on the canvas, from what the app ALREADY knows (no new data, no
 * probe): the domain's own certificate check (`certCheckStatus`, always there) and — while the certificate
 * layer is on — a renewal failing in the inventory. No TLS served: an open lock.
 */
import type { CertCheckStatus } from '../types/models';

export type CertLockTone = 'ok' | 'warn' | 'bad' | 'unknown' | 'none';

export function certLockTone(certificateType: string | null | undefined, status: CertCheckStatus | null | undefined, renewalFailing = false): CertLockTone {
  if (certificateType === 'NONE') return 'none';
  if (renewalFailing || status === 'DEFAULT_CERT') return 'bad';
  if (status === 'EXPIRING' || status === 'STAGING') return 'warn';
  if (status === 'OK') return 'ok';
  return 'unknown'; // not checked yet, the TLS check failed (ERROR), or the host did not answer (UNREACHABLE)
}
