// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** « My perimeter » → my domains (live certificate) and my services (health-check, D3) — read and operate only. */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { HeartIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { domainApi, serviceApi, certificateApi } from '../../services/api';
import { BTN_SECONDARY } from '../../lib/ui';
import type { Domain, Service } from '../../types/models';

interface LiveCert { ok?: boolean; issuer?: string; notAfter?: string; error?: string }

export function ClientDomains() {
  const { t } = useTranslation('delegation');
  const [live, setLive] = useState<Record<string, LiveCert>>({});
  const { data: domains = [] } = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data) });
  const probe = useMutation({
    mutationFn: (id: string) => certificateApi.getLiveCertificate(id).then((r) => [id, r.data as LiveCert] as const),
    onSuccess: ([id, cert]) => setLive((m) => ({ ...m, [id]: cert })),
    onError: () => toast.error(t('client.actionFailed')),
  });
  if (domains.length === 0) return <p className="text-sm text-content-muted">{t('client.noDomain')}</p>;
  return (
    <ul className="space-y-2" data-testid="client-domains">
      {domains.map((d) => (
        <li key={d.id} className="bg-surface-secondary rounded-lg border border-border p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium text-content-primary">{d.name}</p>
            <p className="text-xs text-content-muted">
              {live[d.id] ? (live[d.id].ok ? t('client.certLive', { issuer: live[d.id].issuer ?? '?', until: live[d.id].notAfter ?? '?' }) : t('client.certError', { error: live[d.id].error ?? '?' }))
                : t('client.certStatus', { status: d.certCheckStatus ?? t('client.unknown') })}
            </p>
          </div>
          <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} disabled={probe.isPending} onClick={() => probe.mutate(d.id)}><LockClosedIcon className="h-4 w-4" />{t('client.checkCert')}</button>
        </li>
      ))}
    </ul>
  );
}

export function ClientServices() {
  const { t } = useTranslation('delegation');
  const queryClient = useQueryClient();
  const { data: services = [] } = useQuery<Service[]>({ queryKey: ['services'], queryFn: () => serviceApi.getServices().then((r) => r.data) });
  const health = useMutation({
    mutationFn: (id: string) => serviceApi.checkHealth(id).then((r) => r.data as { status: string }),
    onSuccess: (r) => { toast.success(t('client.healthResult', { status: r.status })); queryClient.invalidateQueries({ queryKey: ['services'] }); },
    onError: () => toast.error(t('client.actionFailed')),
  });
  if (services.length === 0) return <p className="text-sm text-content-muted">{t('client.noService')}</p>;
  return (
    <ul className="space-y-2" data-testid="client-services">
      {services.map((s) => (
        <li key={s.id} className="bg-surface-secondary rounded-lg border border-border p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium text-content-primary">{s.name}</p>
            <p className="text-xs text-content-muted">{s.status} · {t('client.backends', { count: s.backends?.length ?? 0 })}</p>
          </div>
          <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} disabled={health.isPending} onClick={() => health.mutate(s.id)}><HeartIcon className="h-4 w-4" />{t('client.healthCheck')}</button>
        </li>
      ))}
    </ul>
  );
}
