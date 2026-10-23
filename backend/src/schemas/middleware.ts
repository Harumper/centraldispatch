// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schema for MiddlewarePreset. The `config` is arbitrary Traefik JSON —
 * we only enforce outer bounds (object, size cap). Anything goes inside;
 * Traefik itself will reject malformed shapes.
 */
import { z } from 'zod';
import { Identifier, Description } from './common.js';

// Enforces an object (not array / primitive) and caps serialized size.
const TraefikConfigObject = z.record(z.string(), z.unknown()).refine(
  v => JSON.stringify(v).length <= 20000,
  'config JSON must be under 20 KB'
);

export const CreateMiddlewarePresetSchema = z.object({
  name: Identifier,
  description: Description,
  config: TraefikConfigObject,
  isSystem: z.boolean().optional(),
}).strict();

export const UpdateMiddlewarePresetSchema = CreateMiddlewarePresetSchema.partial().strict();

export type CreateMiddlewarePresetInput = z.infer<typeof CreateMiddlewarePresetSchema>;
export type UpdateMiddlewarePresetInput = z.infer<typeof UpdateMiddlewarePresetSchema>;
