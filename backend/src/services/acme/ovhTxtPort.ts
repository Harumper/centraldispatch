// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — PURE OVH TXT port over injected low-level ops + a persistent id
 * store, so its targeted-purge behaviour is unit-testable without ovhService/prisma.
 *
 * Purge is SURGICAL: it deletes ONLY the ovhRecordIds this emitter persisted (a
 * crashed prior run), never a name-wide wipe of `_acme-challenge`. This port has NO
 * zone-listing capability (ops = create/delete by id only), so a concurrent
 * renewal's challenge and the third-party "acme" placeholder cannot be touched by
 * construction.
 */
import type { ChallengeStore } from './challengeStore.js';
import type { OvhTxtPort } from './wildcardIssuer.js';

/** Low-level OVH TXT ops (create/delete both bundle the zone refresh in ovhService). */
export interface OvhLowLevelOps {
  /** POST a `_acme-challenge` TXT with `value` (+ refresh). Returns the OVH record id. */
  createTxt(value: string): Promise<number>;
  /**
   * Delete the `_acme-challenge` TXT whose value EXACTLY equals `value` (+ refresh).
   * IDEMPOTENT: a no-op if no such record exists (already gone). Only exact-value
   * matches are deleted — never the placeholder or a concurrent challenge.
   */
  deleteByValue(value: string): Promise<void>;
}

export function makeOvhTxtPort(ops: OvhLowLevelOps, store: ChallengeStore): OvhTxtPort {
  return {
    async createChallengeTxt(values) {
      const ids: number[] = [];
      for (const value of values) {
        // C1: persist the value BEFORE the OVH POST → a crash mid-create still
        // leaves the value tracked, so cleanup can delete it by value.
        await store.remember(value);
        ids.push(await ops.createTxt(value));
      }
      return { ids };
    },
    async cleanup() {
      // Drains this run's values AND any crash orphan from a prior run. Deletes by
      // EXACT value (idempotent); forgets ONLY after the delete resolves — so a
      // transient OVH error keeps the value tracked for a retry next run (C1/C2).
      for (const value of await store.list()) {
        await ops.deleteByValue(value);
        await store.forget(value);
      }
    },
  };
}
