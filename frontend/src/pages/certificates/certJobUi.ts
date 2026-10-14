// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-2a — shared by the action components: job status colours, why an issuing job could not run. */
import type { CertJob, CertManagerStatus } from '../../services/certManagerApi';

export const JOB_STATUS_CLASS: Record<CertJob['status'], string> = {
  PENDING: 'bg-surface-tertiary text-content-secondary', RUNNING: 'badge-info',
  DONE: 'badge-success', FAILED: 'badge-danger',
};

/** Why an issuing job could not run now, or null. */
export function engineBlocker(status: CertManagerStatus | undefined): 'down' | 'inert' | null {
  if (!status?.alive) return 'down';
  return status.state?.active ? null : 'inert';
}
