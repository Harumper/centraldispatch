// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for Traefik entry points and WAF config.
 */
import { z } from 'zod';
import { RoutingMode } from '@prisma/client';
import { Port, Identifier, Description, PathPrefix } from './common.js';

const TransportSchema = z.enum(['TCP', 'UDP']);
// Derived from the Prisma-generated enum RoutingMode — cannot drift from the DB.
// Previously a hand-written z.enum(['HTTP','TCP','UDP']) where 'TCP'/'UDP' were
// not even valid DB values, so HTTPS / *_PASSTHROUGH 400'd.
const RoutingModeSchema = z.nativeEnum(RoutingMode);
const WafModeSchema = z.enum(['BLOCK', 'DETECT']);
const WafLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'PARANOID']);

// respondingTimeouts in seconds, 0 = unlimited (Traefik semantics), capped at 24h.
const TimeoutSeconds = z.number().int().min(0).max(86400);

export const CreateEntryPointSchema = z.object({
  name: Identifier,
  port: Port.or(z.string().regex(/^\d+$/).transform(v => parseInt(v, 10))),
  transport: TransportSchema.optional(),
  routingMode: RoutingModeSchema.optional(),
  tlsEnabled: z.boolean().optional(),
  certResolver: z.string().max(64).nullable().optional(),
  proxyProtocol: z.boolean().optional(),
  forwardedHeaders: z.boolean().optional(),
  readTimeoutSec: TimeoutSeconds.optional(),
  writeTimeoutSec: TimeoutSeconds.optional(),
  idleTimeoutSec: TimeoutSeconds.optional(),
  description: Description,
}).strict();

export const UpdateEntryPointSchema = CreateEntryPointSchema.partial().strict();

export const CreateDefaultEntryPointsSchema = z.object({
  force: z.boolean().optional(),
}).strict().optional();

export const UpdateWafSettingsSchema = z.object({
  wafMode: WafModeSchema.optional(),
  wafLevel: WafLevelSchema.optional(),
  wafEnabled: z.boolean().optional(),
}).strict();

// ModSecurity target: COLLECTION or COLLECTION:name (e.g. ARGS, ARGS:code,
// REQUEST_COOKIES:session). Constrained so it can't break out of the generated
// SecRule directive string (no quotes/semicolons/whitespace).
const WafTargetSchema = z.string()
  .regex(/^[A-Z_]+(:[A-Za-z0-9_.-]+)?$/, 'target must be COLLECTION or COLLECTION:name (e.g. ARGS:code)')
  .max(128);

// Every field below is interpolated into a generated ModSecurity SecRule
// directive (wafConfigGenerator). A quote, comma or newline would let an
// OPERATOR inject arbitrary directives (e.g. SecRuleEngine Off), so each field
// is constrained to its real format here — the generator re-checks as a last
// barrier for values already stored before this validation existed.
const WafRuleId = z.union([
  z.string().regex(/^\d{1,9}$/, 'ruleId must be a numeric CRS rule id'),
  z.number().int().min(1).max(999999999),
]).transform(v => String(v));

const WafExclusionSchema = z.object({
  // Same allowlist as Traefik PathPrefix rules: an URI prefix, nothing that can
  // close the "@beginsWith …" operator string.
  path: PathPrefix,
  ruleIds: z.array(WafRuleId).min(1).max(64),
  // Free text, but it is emitted as a `# comment` line: no line break or control
  // character may end the comment and start a live directive.
  description: z.string().max(512)
    .refine(v => !/\p{Cc}/u.test(v), 'description must not contain line breaks or control characters')
    .optional(),
  target: WafTargetSchema.optional(),
}).strict();

export const UpdateWafExclusionsSchema = z.object({
  exclusions: z.array(WafExclusionSchema).max(256),
}).strict();

// Brique 4 — a domain's WAF (PUT /domains/:id/waf): the same exclusion format, now per domain.
export const UpdateDomainWafSchema = z.object({
  wafEnabled: z.boolean().optional(),
  wafMode: z.enum(['BLOCK', 'DETECT']).optional(),
  wafLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'PARANOID']).optional(),
  wafExclusions: z.array(WafExclusionSchema).max(256).optional(),
}).strict();
