// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — persistent registry of the ACME DNS-01 challenge TXT records THIS
 * emitter created. It exists solely so a crashed run (process killed before the
 * `finally` cleanup) can be purged by EXACT ovhRecordId — never by wiping the
 * shared `_acme-challenge` name (CNAME-delegation targets of external domains,
 * concurrent renewals, and a third-party "acme" placeholder live under it too).
 *
 * Interface only (no prisma import here) so the OVH port's targeted-purge logic is
 * unit-testable with an in-memory fake. The live Prisma implementation is in
 * challengeStorePrisma.ts.
 */
export interface ChallengeStore {
  /** Record a challenge TXT value we are about to publish (persist BEFORE the POST). */
  remember(value: string): Promise<void>;
  /** Drop a value once its OVH TXT has been deleted. */
  forget(value: string): Promise<void>;
  /** Challenge values still owned by this emitter (this run + crash orphans). */
  list(): Promise<string[]>;
}
