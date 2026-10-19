// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The redundant covered rows (lib/certRedundancy), from the queries the TLS pages already make — the whole inventory,
 * the cert-manager status (the Masters' served files), the domains (their live check on :443). One source of truth for
 * every place a row's state is shown: the inventory, the domain's TLS view, a certificate's detail, the transit.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { certManagerApi, domainApi } from '../../services/api';
import { redundantRows, servedFilesOf, type Redundant } from '../../lib/certRedundancy';
import type { Domain } from '../../types/models';

export interface CertRedundancy { byId: Map<string, Redundant>; /** their nameKeys (the cert-manager's « failing » summary lists by nameKey) */ nameKeys: Set<string> }

export function useCertRedundancy(): CertRedundancy {
  const certs = useQuery({ queryKey: ['cert-inventory', { sort: 'name' }], queryFn: () => certManagerApi.inventory({ sort: 'name' }), retry: false });
  const status = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, retry: false });
  const domains = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data), retry: false });
  return useMemo(() => {
    const byId = redundantRows({
      all: certs.data ?? [], servedFiles: servedFilesOf(status.data),
      domainCheck: (id) => domains.data?.find((d) => d.id === id)?.certCheckStatus,
    });
    return { byId, nameKeys: new Set((certs.data ?? []).filter((c) => byId.has(c.id)).map((c) => c.nameKey)) };
  }, [certs.data, status.data, domains.data]);
}
