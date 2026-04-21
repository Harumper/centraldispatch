/**
 * Zod schemas for Route create/update.
 */
import { z } from 'zod';
import { Identifier, Subdomain, PathPrefix } from './common.js';

const RouteTypeSchema = z.enum(['HTTP', 'TCP', 'UDP']);
const WafModeSchema = z.enum(['BLOCK', 'DETECTION']);
const WafLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);

const CustomHeaderSchema = z.record(
  z.string().min(1).max(64).regex(/^[A-Za-z0-9-]+$/),
  z.string().max(1024)
);

/** Middleware references — stored as JSON array of preset names. */
const MiddlewareRefs = z.array(z.string().min(1).max(64)).max(32);

export const CreateRouteSchema = z.object({
  name: Identifier,
  domainId: z.string().uuid(),
  serviceId: z.string().uuid().nullable().optional(),
  type: RouteTypeSchema.optional(),
  subdomain: Subdomain.optional(),
  pathPrefix: PathPrefix.nullable().optional(),
  serviceUrl: z.string().max(512),
  serviceName: z.string().max(120).nullable().optional(),
  middlewares: MiddlewareRefs.optional(),
  tlsEnabled: z.boolean().optional(),
  certResolver: z.enum(['letsencrypt', 'mkcert', 'self-signed']).optional(),
  priority: z.number().int().min(-1000).max(1000).optional(),
  enabled: z.boolean().optional(),
  stripPrefix: z.boolean().optional(),
  passHostHeader: z.boolean().optional(),
  websocket: z.boolean().optional(),
  customHeaders: CustomHeaderSchema.optional(),
  basicAuth: z.string().max(512).nullable().optional(),
  ipWhitelist: z.array(z.string().max(64)).max(64).optional(),
  wafEnabled: z.boolean().optional(),
  wafMode: WafModeSchema.optional(),
  wafLevel: WafLevelSchema.optional(),
  wafCustomRules: z.array(z.string().max(4096)).max(64).optional(),
  responseTimeout: z.number().int().min(0).max(600000).optional(),
  idleTimeout: z.number().int().min(0).max(3600000).optional(),
}).strict();

export const UpdateRouteSchema = CreateRouteSchema.partial().strict();

export type CreateRouteInput = z.infer<typeof CreateRouteSchema>;
export type UpdateRouteInput = z.infer<typeof UpdateRouteSchema>;
