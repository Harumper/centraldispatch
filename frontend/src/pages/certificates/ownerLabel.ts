// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ManagedCertificate } from '../../services/certManagerApi';

/** Who issued / holds it, as the UI names it. */
export function ownerLabel(cert: ManagedCertificate, t: (k: string, o?: Record<string, unknown>) => string): string {
  return cert.owner.kind === 'CONSUMER' ? t('owner.CONSUMER', { name: cert.owner.name ?? '—' }) : t(`owner.${cert.owner.kind}`);
}
