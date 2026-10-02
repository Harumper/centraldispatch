// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S5/Settings Lot 2: the internal-DNS (Technitium) overview shared by the
 * dashboard tile and the Settings › DNS "Local zones" section — one place for the
 * "which domains are resolved internally and how is their S4 check" arithmetic.
 * Technitium is only polled when at least one domain is a local zone.
 */
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { dnsApi, domainApi } from '../services/api';
import type { Domain, LocalCheckStatus } from '../types/models';

export const LOCAL_CHECK_ALERTS: ReadonlySet<LocalCheckStatus> = new Set<LocalCheckStatus>(['TXT_MISSING', 'CASCADE_LEAK', 'DNS_DOWN']);

export interface DnsStatus { online: boolean; error?: string }
/** Technitium zone as returned by GET /dns/zones (`internal` = built-in zones such as localhost / arpa). */
export interface TechnitiumZone { name: string; type?: string; internal?: boolean; disabled?: boolean }

export interface LocalDnsSummary {
  domainsLoaded: boolean;
  /** Domains resolved internally (localZone), sorted by name. */
  local: Domain[];
  ok: number;
  alerts: Domain[];
  unchecked: number;
  status: DnsStatus | undefined;
  /** Non-internal Technitium zones; undefined until loaded or when `withZones` is off. */
  zones: TechnitiumZone[] | undefined;
  zonesError: boolean;
}

export function useLocalDnsSummary({ withZones = false }: { withZones?: boolean } = {}): LocalDnsSummary {
  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((r: AxiosResponse) => r.data),
  });
  const local = (domains ?? []).filter(d => d.localZone).sort((a, b) => a.name.localeCompare(b.name));
  const enabled = local.length > 0;
  const { data: status } = useQuery<DnsStatus>({
    queryKey: ['dns-status'],
    queryFn: () => dnsApi.status().then((r: AxiosResponse) => r.data),
    enabled,
    refetchInterval: 60_000,
  });
  const zonesQuery = useQuery<TechnitiumZone[]>({
    queryKey: ['dns-zones'],
    queryFn: () => dnsApi.listZones().then((r: AxiosResponse) => r.data),
    enabled: enabled && withZones,
  });
  return {
    domainsLoaded: domains !== undefined,
    local,
    ok: local.filter(d => d.localCheckStatus === 'OK').length,
    alerts: local.filter(d => d.localCheckStatus && LOCAL_CHECK_ALERTS.has(d.localCheckStatus)),
    unchecked: local.filter(d => !d.localCheckStatus).length,
    status,
    zones: zonesQuery.data?.filter(z => !z.internal),
    zonesError: zonesQuery.isError,
  };
}
