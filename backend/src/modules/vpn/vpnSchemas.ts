// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';

/** The public NAME the remote machines dial (DNS name or IPv4) — no port: it comes from the .env. */
const publicHost = z.string().trim().max(253)
  .regex(/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/, 'Expected a host name, without port (the port is VPN_PUBLIC_PORT in the .env)');

export const SaveVpnSettingsSchema = z.object({
  cidr: z.string().trim().min(9).max(18),
  publicHost: z.union([publicHost, z.literal(''), z.null()]).optional(),
}).strict();

export const PreflightSchema = z.object({ cidr: z.string().trim().min(1).max(18) }).strict();

export const EndpointCheckSchema = z.object({ host: publicHost }).strict();

/** Remote backend: its name is also the Nebula cert name of its machine — conservative charset. */
export const RemoteBackendCreateSchema = z.object({
  name: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/, 'Letters, digits, dot, dash or underscore (max 63)'),
  description: z.string().trim().max(500).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
}).strict();

export const RemoteTestSchema = z.object({ port: z.number().int().min(1).max(65535) }).strict();
