// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared constants for DNS credential forms (multi-provider L1): the provider list, the OVH
 * endpoints and the Cloudflare token guidance. The full-page form is OvhCredentialNew.tsx.
 */
import type { DnsProviderType } from '../../types/models';

export const PROVIDERS: Array<{ value: DnsProviderType; label: string }> = [
  { value: 'OVH', label: 'OVH' },
  { value: 'CLOUDFLARE', label: 'Cloudflare' },
];

/** Where a scoped token is created; the exact permissions it needs are in i18n (cloudflare.*). */
export const CLOUDFLARE_TOKENS_URL = 'https://dash.cloudflare.com/profile/api-tokens';
export const CLOUDFLARE_PERMISSIONS = ['Zone:Read', 'DNS:Edit'] as const;

export interface OvhFormData {
  name: string;
  appKey: string;
  appSecret: string;
  consumerKey: string;
  endpoint: string;
}

interface Endpoint {
  value: string;
  label: string;
}

export const endpoints: Endpoint[] = [
  { value: 'ovh-eu', label: 'OVH Europe (ovh-eu)' },
  { value: 'ovh-us', label: 'OVH US (ovh-us)' },
  { value: 'ovh-ca', label: 'OVH Canada (ovh-ca)' },
  { value: 'kimsufi-eu', label: 'Kimsufi Europe' },
  { value: 'kimsufi-ca', label: 'Kimsufi Canada' },
  { value: 'soyoustart-eu', label: 'So You Start Europe' },
  { value: 'soyoustart-ca', label: 'So You Start Canada' },
];
