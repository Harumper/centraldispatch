// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificates top refonte lot 3 — the status line, derived on the client from what the page already has (no
 * API call added): the certificates LISTED (the inventory as filtered), those to renew (EXPIRING), and those
 * failing — from the SAME source as the « renewal failing » banner (the cert-manager's summary, global).
 * `filtered`: a filter other than the sort is on — the first two counts are then the list's, not the total.
 */
import type { CertState, InventoryFilters } from '../services/certManagerApi';

export interface CertCounters { listed: number; toRenew: number; failing: number; filtered: boolean }

export function certCounters(certs: ReadonlyArray<{ state: CertState }> | undefined, failingCount: number, filters: InventoryFilters): CertCounters {
  const list = certs ?? [];
  const filtered = !!(filters.state?.length || filters.expiringWithinDays !== undefined || filters.cran || filters.owner);
  return { listed: list.length, toRenew: list.filter((c) => c.state === 'EXPIRING').length, failing: failingCount, filtered };
}
