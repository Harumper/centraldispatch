// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — the data the domain-first view reads: the SAME queries (and cache keys) as the pages that manage
 * each part (Domains, Services, Containers, Settings, the certificate inventory). Read only, no endpoint added.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { serviceApi, domainApi, traefikApi, settingsApi } from '../../services/api';
import { certManagerApi } from '../../services/certManagerApi';
import { domainTlsViews, type DomainTls } from '../../lib/tlsHouse';
import { servedFilesOf } from '../../lib/certRedundancy';
import type { AppSettings, Domain, Service, TraefikInstance } from '../../types/models';

export function useTlsHouse(): { views: DomainTls[]; isLoading: boolean; isError: boolean } {
  const domains = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data) });
  const services = useQuery<Service[]>({ queryKey: ['services'], queryFn: () => serviceApi.getServices({ includeRoutes: true }).then((r) => r.data) });
  const instances = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const settings = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  // The inventory may be unavailable (no cert-manager, a scoped role): the view still stands on the domains' own check.
  const certs = useQuery({ queryKey: ['cert-inventory', { sort: 'name' }], queryFn: () => certManagerApi.inventory({ sort: 'name' }), retry: false });
  const status = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, retry: false }); // the Masters' served files (redundancy proof)
  const views = useMemo(
    () => (domains.data ? domainTlsViews(domains.data, services.data ?? [], instances.data ?? [], certs.data ?? [], { freshDays: settings.data?.backendProbeFreshDays, servedFiles: servedFilesOf(status.data) }) : []),
    [domains.data, services.data, instances.data, certs.data, settings.data?.backendProbeFreshDays, status.data],
  );
  return { views, isLoading: domains.isLoading, isError: domains.isError };
}
