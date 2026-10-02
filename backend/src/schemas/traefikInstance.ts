// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for Traefik instance create/update payloads.
 *
 * These endpoints eventually drive dockerode, so the schemas focus on:
 *  - a strict `name` format (used verbatim in the container name)
 *  - port numbers bounded to TCP/UDP range
 *  - enum fields matched against the Prisma enums
 *  - no unknown keys (`.strict()`) so surprise payloads can't slip through
 */
import { z } from 'zod';

const NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_\-. ]{0,62}$/;

const Port = z.number().int().min(1).max(65535);
const OptionalPort = Port.nullable().optional();

const TraefikRoleSchema = z.enum(['MASTER', 'DISPATCHER']);
const WafModeSchema = z.enum(['BLOCK', 'DETECT']);
const WafLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'PARANOID']);

export const CreateTraefikInstanceSchema = z.object({
  name: z.string().regex(NAME_PATTERN, 'name must be alphanumeric with hyphens/underscores'),
  description: z.string().max(500).optional().nullable(),
  role: TraefikRoleSchema.optional(),
  parentId: z.string().uuid().optional().nullable(),
  httpPort: Port.optional(),
  httpsPort: Port.optional(),
  dashboardPort: OptionalPort,
  metricsPort: OptionalPort,
  positionX: z.number().optional(),
  positionY: z.number().optional(),
  dockerEnabled: z.boolean().optional(),
  // `dockerNetwork` is deliberately absent: the column is vestigial since A2
  // (real networks come from inspect) and the forms no longer send it.
  dockerExposedByDefault: z.boolean().optional(),
  wafEnabled: z.boolean().optional(),
  wafMode: WafModeSchema.optional(),
  wafLevel: WafLevelSchema.optional(),
}).strict();

export const UpdateTraefikInstanceSchema = CreateTraefikInstanceSchema.partial().strict();

// FEAT-CUSTOMCFG: raw dynamic-config escape hatch. Deliberately NOT part of
// UpdateTraefikInstanceSchema (which is traefik:write) — it has its own
// traefik:admin endpoint. nullable() allows clearing the custom config.
export const UpdateCustomConfigSchema = z.object({
  customConfig: z.string().max(262144).nullable(),
}).strict();

// A2/NETWORK: external Docker networks a Master joins (cd-ext-* convention only,
// so this can never request an app-managed cd-ctrl-* or an arbitrary network).
// traefik:admin endpoint, separate from the traefik:write instance schema.
const ExternalNetworkName = z.string().regex(/^cd-ext-[a-z0-9][a-z0-9-]{0,61}$/, 'must match cd-ext-<name>');
export const UpdateExternalNetworksSchema = z.object({
  externalNetworks: z.array(ExternalNetworkName).max(16),
}).strict();

// Per-instance auto-update opt-in (traefik:write). Selects the instance for the
// manual "run auto-updates" action, AND-gated by the global master switch.
export const UpdateInstanceAutoUpdateSchema = z.object({
  autoUpdate: z.boolean(),
}).strict();

export type CreateTraefikInstanceInput = z.infer<typeof CreateTraefikInstanceSchema>;
export type UpdateTraefikInstanceInput = z.infer<typeof UpdateTraefikInstanceSchema>;
