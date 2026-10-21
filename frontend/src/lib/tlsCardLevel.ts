// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS « By domain » cards — the lateral stripe (lib/cardHealth's language, as Domains) from what useTlsHouse
 * ALREADY computed: no posture recomputed, only read. Red: the served certificate is bad, or a backend hop is clear AND
 * exposed. Yellow: the certificate warns, a termination handover is in progress, or a backend hop is unverified /
 * unverifiable. Gray: no certificate followed. Green otherwise — an internal clear hop never raises it (Bundle 2).
 */
import type { HealthLevel } from './cardHealth';
import type { DomainTls } from './tlsHouse';

export function tlsCardLevel(v: Pick<DomainTls, 'cert' | 'termination' | 'backend'>): HealthLevel {
  const head = v.backend.head;
  if (v.cert.tone === 'bad' || (head === 'clear' && v.backend.clear === 'exposed')) return 'red';
  if (v.cert.tone === 'warn' || v.termination.handover || head === 'unverified' || head === 'unverifiable') return 'yellow';
  if (v.cert.tone === 'none') return 'gray';
  return 'green';
}
