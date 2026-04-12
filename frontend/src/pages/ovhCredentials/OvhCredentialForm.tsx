/**
 * Shared constants for OVH credential forms.
 * The modal component that used to live here has been replaced by
 * the full-page OvhCredentialNew.tsx — only the endpoint list and
 * form data type are kept for reuse.
 */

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
