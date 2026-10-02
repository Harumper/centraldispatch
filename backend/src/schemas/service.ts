// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for Service create/update. Services now always reference
 * backends via the junction table — the old host/port fields on Service
 * are deprecated and rejected here.
 */
import { z } from 'zod';
import { LoadBalancerStrategy } from '@prisma/client';
import { Port, Host, Identifier, Description, TagList, Duration } from './common.js';

const ProtocolSchema = z.enum(['http', 'https', 'h2c', 'tcp', 'udp']);
const ServiceTypeSchema = z.enum(['HTTP', 'TCP', 'UDP']);
// Derived from the Prisma-generated enum — single source of truth, no drift.
const LoadBalancerStrategySchema = z.nativeEnum(LoadBalancerStrategy);
const HealthCheckMethodSchema = z.enum(['TCP', 'HEAD', 'GET', 'ICMP', 'NONE']);
const EnvironmentSchema = z.enum(['', 'production', 'staging', 'development', 'testing']).optional();

/**
 * A backend entry on a service can be either:
 *  - a reference to a managed Backend record (`backendId`), or
 *  - a direct host (`host`) — useful for one-off endpoints (Proxmox, iDRAC,
 *    IPMI, …) where creating a full Backend record is overkill. The API
 *    upserts an auto-tagged Backend row behind the scenes.
 */
const ByBackendId = z.object({
  backendId: z.string().uuid(),
  port: Port,
  protocol: ProtocolSchema.optional(),
  weight: z.number().int().min(1).max(100).optional(),
}).strict();

const ByHost = z.object({
  host: Host,
  port: Port,
  protocol: ProtocolSchema.optional(),
  weight: z.number().int().min(1).max(100).optional(),
  ephemeral: z.boolean().optional(),
}).strict();

export const ServiceBackendEntrySchema = z.union([ByBackendId, ByHost]);

export const CreateServiceSchema = z.object({
  name: Identifier,
  description: Description,
  type: ServiceTypeSchema.optional(),
  healthEndpoint: z.string().max(256).nullable().optional(),
  healthCheckMethod: HealthCheckMethodSchema.optional(),
  healthCheckInterval: z.number().int().min(10).max(3600).optional(),
  tags: TagList.optional(),
  environment: EnvironmentSchema.or(z.string().max(40)).optional(),
  positionX: z.number().optional(),
  positionY: z.number().optional(),
  loadBalancer: z.boolean().optional(),
  lbStrategy: LoadBalancerStrategySchema.optional(),
  lbStickySessions: z.boolean().optional(),
  lbCookieName: z.string().max(64).nullable().optional(),
  lbHealthCheck: z.boolean().optional(),
  lbHealthPath: z.string().max(256).nullable().optional(),
  lbHealthInterval: Duration.optional(),
  lbHealthTimeout: Duration.optional(),
  lbPassHostHeader: z.boolean().optional(),
  insecureSkipVerify: z.boolean().optional(),
  backends: z.array(ServiceBackendEntrySchema).min(1).max(64),
}).strict();

export const UpdateServiceSchema = CreateServiceSchema.partial().extend({
  status: z.enum(['UNKNOWN', 'ONLINE', 'OFFLINE', 'DEGRADED']).optional(),
}).strict();

export type CreateServiceInput = z.infer<typeof CreateServiceSchema>;
export type UpdateServiceInput = z.infer<typeof UpdateServiceSchema>;
