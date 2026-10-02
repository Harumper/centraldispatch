// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for canvas state. The state is UI positions and connection
 * toggles — arbitrary keys are normal, but we bound the structure shape so
 * attackers can't drop megabyte-sized blobs in the state file.
 */
import { z } from 'zod';

const ViewportSchema = z.object({
  x: z.number(),
  y: z.number(),
  zoom: z.number().min(0.1).max(5),
}).partial();

const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const ConnectionStateSchema = z.object({
  enabled: z.boolean().optional(),
  lastToggled: z.string().max(40).optional(),
}).strict();

// Canvas state is an open map of well-known sections. We use passthrough on
// the leaf objects (positions, connection states) to stay flexible while
// keeping an upper bound on the payload.
export const UpdateCanvasStateSchema = z.object({
  viewport: ViewportSchema.optional(),
  serviceGroups: z.record(z.string().max(120), z.unknown()).optional(),
  connections: z.record(z.string().max(200), ConnectionStateSchema.partial()).optional(),
  internetNode: z.object({
    position: PositionSchema.partial().optional(),
  }).passthrough().optional(),
  positions: z.record(z.string().max(120), PositionSchema.partial()).optional(),
}).passthrough().refine(
  v => JSON.stringify(v).length <= 200 * 1024,
  'canvas state payload must stay under 200 KB'
);

export const UpdateConnectionSchema = z.object({
  enabled: z.boolean().optional(),
}).strict();

export const UpdateInternetSchema = z.object({
  position: PositionSchema.partial().optional(),
  label: z.string().max(80).optional(),
  visible: z.boolean().optional(),
}).passthrough();
