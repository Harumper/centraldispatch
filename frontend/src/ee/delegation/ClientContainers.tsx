// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** « My perimeter » → my containers: state, logs, restart, recreate (D3). No create/delete: a client cannot. */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowPathIcon, DocumentTextIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import LogsModal from '../../components/LogsModal';
import { BTN_SECONDARY } from '../../lib/ui';
import type { TraefikInstance } from '../../types/models';

export default function ClientContainers() {
  const { t } = useTranslation('delegation');
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [logsOf, setLogsOf] = useState<TraefikInstance | null>(null);
  const { data: instances = [], isLoading } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const done = (key: string) => () => { toast.success(t(key)); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); };
  const fail = () => toast.error(t('client.actionFailed'));
  const restart = useMutation({ mutationFn: (id: string) => traefikApi.restart(id), onSuccess: done('client.restarted'), onError: fail });
  const recreate = useMutation({ mutationFn: (id: string) => traefikApi.recreate(id), onSuccess: done('client.recreateStarted'), onError: fail });
  const ask = async (kind: 'restart' | 'recreate', i: TraefikInstance) => {
    const ok = await confirm({ title: t(`client.${kind}Title`, { name: i.name }), message: t(`client.${kind}Message`), confirmLabel: t(`client.${kind}`), variant: 'danger' });
    if (ok) (kind === 'restart' ? restart : recreate).mutate(i.id);
  };

  if (isLoading) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  if (instances.length === 0) return <p className="text-sm text-content-muted" data-testid="client-no-container">{t('client.noContainer')}</p>;
  return (
    <ul className="space-y-3" data-testid="client-containers">
      {instances.map((i) => (
        <li key={i.id} className="bg-surface-secondary rounded-xl border border-border p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium text-content-primary">{i.name}</p>
            <p className="text-xs text-content-muted">{i.containerName} · {i.status}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} onClick={() => setLogsOf(i)}><DocumentTextIcon className="h-4 w-4" />{t('client.logs')}</button>
            <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} disabled={restart.isPending} onClick={() => ask('restart', i)}><ArrowPathIcon className="h-4 w-4" />{t('client.restart')}</button>
            <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} disabled={recreate.isPending} onClick={() => ask('recreate', i)}><WrenchScrewdriverIcon className="h-4 w-4" />{t('client.recreate')}</button>
          </div>
        </li>
      ))}
      {logsOf && <LogsModal instance={logsOf} onClose={() => setLogsOf(null)} />}
    </ul>
  );
}
