import { useQuery } from '@tanstack/react-query';
import { settingsApi } from '../services/api';

/** Shape of GET /settings/acme-status (lot 2 ACME: credential name/endpoint + hub zone added). */
export interface AcmeStatus {
  configured: boolean;
  email: string | null;
  challengeType: 'HTTP' | 'DNS';
  dnsProvider: string | null;
  credentialName: string | null;
  credentialEndpoint: string | null;
  acmeDelegationZone: string | null;
  message?: string;
}

/** Single cache entry for "how are certificates issued" (settings recap + Master card). */
export function useAcmeStatus() {
  return useQuery<AcmeStatus>({
    queryKey: ['acme-status'],
    queryFn: () => settingsApi.getAcmeStatus().then((res) => res.data),
  });
}
