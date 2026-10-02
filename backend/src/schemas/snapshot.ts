// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for the /api/snapshots mutating endpoints.
 * Matches the SnapshotLevel / RestoreStrategy types in services/snapshot/types.
 */
import { z } from 'zod';

export const SnapshotLevelSchema = z.enum(['metadata', 'config', 'full']);
export const RestoreStrategySchema = z.enum(['merge']); // `replace` was never implemented

export const CreateSnapshotSchema = z.object({
  level: SnapshotLevelSchema.optional(),
}).strict();

export const RestoreSnapshotSchema = z.object({
  dryRun: z.boolean().optional(),
  strategy: RestoreStrategySchema.optional(),
  /** Required to restore onto a NON-empty database (the API answers 409 otherwise). */
  confirmed: z.boolean().optional(),
}).strict();

export type CreateSnapshotInput = z.infer<typeof CreateSnapshotSchema>;
export type RestoreSnapshotInput = z.infer<typeof RestoreSnapshotSchema>;
