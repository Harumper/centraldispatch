// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot E — the posture of EACH junction of a service (its Backends tab rows): servicePosture's entries (one per route ×
 * junction) keyed by the junction, the weakest when several domains route to it. Same sources as the services list.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { domainApi, settingsApi, traefikApi } from '../../services/api';
import { POSTURE_ORDER, servicePosture, type PostureEntry } from '../../lib/servicePosture';
import type { AppSettings, Domain, Service, TraefikInstance } from '../../types/models';

export function useJunctionPostures(service: Service): Map<string, PostureEntry> {
  const { data: domains } = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r: AxiosResponse) => r.data) });
  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data) });
  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data), retry: false });
  return useMemo(() => {
    const out = new Map<string, PostureEntry>();
    if (!domains || !instances) return out;
    const p = servicePosture(service as never, new Map(domains.map((d) => [d.id, d as never])), instances as never, new Date(), settings?.backendProbeFreshDays);
    for (const j of service.backends ?? []) {
      const target = `${j.backend?.host}:${j.port}`;
      for (const e of p.entries) {
        if (e.routeType !== 'HTTP' || e.target !== target || !e.state) continue;
        const w = out.get(j.id);
        if (!w || POSTURE_ORDER.indexOf(e.state) < POSTURE_ORDER.indexOf(w.state!)) out.set(j.id, e);
      }
    }
    return out;
  }, [service, domains, instances, settings?.backendProbeFreshDays]);
}
