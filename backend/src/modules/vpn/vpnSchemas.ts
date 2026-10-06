// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';

/** host:port the off-LAN machines dial over UDP (DNS name or IPv4). */
const endpoint = z.string().trim().max(253).regex(/^[a-zA-Z0-9.-]+:\d{1,5}$/, 'Expected host:port').refine((v) => {
  const port = Number(v.split(':').pop());
  return port >= 1 && port <= 65535;
}, 'Port out of range');

export const SaveVpnSettingsSchema = z.object({
  cidr: z.string().trim().min(9).max(18),
  publicEndpoint: z.union([endpoint, z.literal(''), z.null()]).optional(),
}).strict();

export const PreflightSchema = z.object({ cidr: z.string().trim().min(1).max(18) }).strict();

/** Machine name: also its Nebula cert name — conservative charset, no spaces. */
export const EnrollMachineSchema = z.object({
  name: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/, 'Letters, digits, dot, dash or underscore (max 63)'),
}).strict();

export const OffLanTestSchema = z.object({
  meshNodeId: z.string().uuid(),
  port: z.number().int().min(1).max(65535),
}).strict();

export const OffLanCreateSchema = z.object({
  meshNodeId: z.string().uuid(),
  name: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Letters, digits, dot, dash or underscore'),
  description: z.string().trim().max(500).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
}).strict();
