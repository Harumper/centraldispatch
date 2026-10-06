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
