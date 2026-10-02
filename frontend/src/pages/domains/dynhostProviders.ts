// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DynHostProvider } from '../../types/models';

/** DynHost protocols offered by the UI (DynHostTab + creation wizard). Mirrors the Prisma enum. */
export const DYNHOST_PROVIDERS: Array<{ value: DynHostProvider; label: string }> = [
  { value: 'OVH', label: 'OVH DynHost (Europe)' },
  { value: 'OVH_API', label: 'OVH API (Canada/Europe)' },
  { value: 'NOIP', label: 'No-IP' },
  { value: 'DYNDNS', label: 'DynDNS' },
  { value: 'CLOUDFLARE', label: 'Cloudflare' },
];
