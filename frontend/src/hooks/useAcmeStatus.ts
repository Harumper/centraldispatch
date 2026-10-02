// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { settingsApi } from '../services/api';

/** Shape of GET /settings/acme-status (lot 2 ACME: credential name/endpoint + hub zone added). */
export interface AcmeStatus {
  configured: boolean;
  email: string | null;
  /** ACME directory URL (production / staging / custom). */
  server?: string;
  challengeType: 'HTTP' | 'DNS';
  dnsProvider: string | null;
  credentialName: string | null;
  credentialEndpoint: string | null;
  /** L2: provider of the hub credential (OVH, CLOUDFLARE…). */
  credentialProvider?: string | null;
  acmeDelegationZone: string | null;
  /** Lot A1: hub credential + delegation zone present → DNS-01 usable. */
  dns01Configured?: boolean;
  /** Lot A1: domains per ACME mode. */
  certModes?: { DNS_WILDCARD: number; HTTP_PER_HOST: number };
  message?: string;
}

/** Single cache entry for "how are certificates issued" (settings recap + Master card). */
export function useAcmeStatus() {
  return useQuery<AcmeStatus>({
    queryKey: ['acme-status'],
    queryFn: () => settingsApi.getAcmeStatus().then((res) => res.data),
  });
}
