/**
 * Zod schemas for Traefik entry points and WAF config.
 */
import { z } from 'zod';
import { Port, Identifier, Description } from './common.js';

const TransportSchema = z.enum(['TCP', 'UDP']);
const RoutingModeSchema = z.enum(['HTTP', 'TCP', 'UDP']);
const WafModeSchema = z.enum(['BLOCK', 'DETECT']);
const WafLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'PARANOID']);

export const CreateEntryPointSchema = z.object({
  name: Identifier,
  port: Port.or(z.string().regex(/^\d+$/).transform(v => parseInt(v, 10))),
  transport: TransportSchema.optional(),
  routingMode: RoutingModeSchema.optional(),
  tlsEnabled: z.boolean().optional(),
  certResolver: z.string().max(64).nullable().optional(),
  proxyProtocol: z.boolean().optional(),
  forwardedHeaders: z.boolean().optional(),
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

export const UpdateWafExclusionsSchema = z.object({
  exclusions: z.array(z.string().max(512)).max(256),
}).strict();
