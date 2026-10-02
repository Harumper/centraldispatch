// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Small schemas for miscellaneous mutating actions.
 */
import { z } from 'zod';

export const UpdateInstancePositionSchema = z.object({
  positionX: z.number(),
  positionY: z.number(),
}).strict();

export const UpdateDomainPositionSchema = UpdateInstancePositionSchema;

export const UpdateInstanceAcmeEmailSchema = z.object({
  email: z.string().email().max(254),
}).strict();

export const UpdateInstanceParentSchema = z.object({
  parentId: z.string().uuid().nullable(),
}).strict();

export const AssignDomainSchema = z.object({
  traefikId: z.string().uuid().nullable(),
}).strict();

// Bulk route creation — each entry is a lightweight route descriptor.
const BulkRouteEntry = z.object({
  name: z.string().max(120).optional(),
  subdomain: z.string().max(253).optional(),
  pathPrefix: z.string().max(512).nullable().optional(),
  serviceId: z.string().uuid().nullable().optional(),
  serviceUrl: z.string().max(512),
  enabled: z.boolean().optional(),
}).strict();

export const BulkCreateRoutesSchema = z.object({
  domainId: z.string().uuid(),
  routes: z.array(BulkRouteEntry).min(1).max(200),
}).strict();

export const CreateDefaultEntryPointsBodySchema = z.object({
  force: z.boolean().optional(),
}).strict();
