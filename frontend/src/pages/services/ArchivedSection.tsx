// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';
import { deletionMessage } from '../../lib/deletionImpact';
import type { AxiosResponse, AxiosError } from 'axios';
import { formatDate } from '../../utils/formatDate';

/** GET /services/archived adds the count of the routes kept attached while archived. */
type ArchivedService = Service & { _count?: { routes: number } };

interface ArchivedSectionProps {
  isExpanded: boolean;
  onToggle: () => void;
}

export default function ArchivedSection({ isExpanded, onToggle }: ArchivedSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const { data: archivedServices } = useQuery<ArchivedService[]>({
    queryKey: ['services-archived'],
    queryFn: () => serviceApi.getArchivedServices().then((res: AxiosResponse) => res.data),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => serviceApi.restoreService(id),
    onSuccess: () => {
      toast.success(t('services:archiveSection.serviceRestored'));
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['services-archived'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('common:errors.saveFailed'));
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: (id: string) => serviceApi.permanentDeleteService(id),
    onSuccess: () => {
      toast.success(t('services:archiveSection.servicePermanentlyDeleted'));
      queryClient.invalidateQueries({ queryKey: ['services-archived'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('common:errors.deleteFailed'));
    },
  });

  // U2 wording: what goes in cascade (Route.serviceId ON DELETE CASCADE).
  const permanentDeleteMessage = (service: ArchivedService) => deletionMessage({
    intro: t('services:archiveSection.deleteConfirm'),
    impacts: [{ count: service._count?.routes ?? 0, singular: t('services:archiveSection.routeSingular'), plural: t('services:archiveSection.routePlural'), effect: t('services:archiveSection.routesDeletedEffect') }],
  });

  const purgeAllMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(ids.map((id) => serviceApi.permanentDeleteService(id)));
      const failed = results.filter((r) => r.status === 'rejected').length;
      return { total: ids.length, failed };
    },
    onSuccess: ({ total, failed }) => {
      if (failed === 0) toast.success(t('services:archiveSection.purgedCount', { count: total }));
      else toast.error(t('services:archiveSection.purgePartial', { ok: total - failed, total, failed }));
      queryClient.invalidateQueries({ queryKey: ['services-archived'] });
      queryClient.invalidateQueries({ queryKey: ['backends'] });
    },
  });

  const handlePurgeAll = async () => {
    if (!archivedServices || archivedServices.length === 0) return;
    const ok = await confirm({
      title: t('services:archiveSection.purgeAllTitle'),
      message: t('services:archiveSection.purgeAllMessage', { count: archivedServices.length }),
      confirmLabel: t('services:archiveSection.deleteAll'),
      variant: 'danger',
    });
    if (ok) purgeAllMutation.mutate(archivedServices.map((s) => s.id));
  };

  if (!archivedServices || archivedServices.length === 0) return null;

  return (
    <div className="mt-6">
      <div
        className="flex items-center gap-2 p-4 bg-surface-secondary rounded-xl border border-border cursor-pointer hover:border-border-secondary"
        onClick={onToggle}
      >
        <ArchiveBoxIcon className="h-5 w-5 text-amber-400" />
        <span className="text-content-primary font-medium">{t('services:archive')}</span>
        <span className="text-xs text-content-muted">({archivedServices.length})</span>
        <span className="text-xs text-content-muted ml-auto mr-2">{t('services:archiveSection.autoPurge')}</span>
        <button
          onClick={(e) => { e.stopPropagation(); handlePurgeAll(); }}
          disabled={purgeAllMutation.isPending}
          className="flex items-center gap-1 px-2 py-1 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded disabled:opacity-50"
          title={t('services:archiveSection.purgeAllTitle')}
        >
          <TrashIcon className="h-3.5 w-3.5" />
          {purgeAllMutation.isPending ? t('services:archiveSection.purging') : t('services:archiveSection.purgeAll')}
        </button>
      </div>
      {isExpanded && (
        <div className="mt-2 space-y-2">
          {archivedServices.map((service) => (
            <div key={service.id} className="flex items-center justify-between p-3 bg-surface-secondary/50 rounded-lg border border-border/50">
              <div>
                <span className="text-content-secondary">{service.name}</span>
                <span className="text-xs text-content-muted ml-2">
                  {t('services:archiveSection.archived')} {service.archivedAt ? formatDate(service.archivedAt) : ''}
                </span>
                {service.backends?.[0] && (
                  <span className="text-xs text-content-muted ml-2 font-mono">
                    {`${service.backends[0].protocol}://${service.backends[0].backend?.host || '?'}:${service.backends[0].port}`}
                  </span>
                )}
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => restoreMutation.mutate(service.id)}
                  disabled={restoreMutation.isPending}
                  className="p-1.5 text-green-400 hover:bg-green-500/10 rounded"
                  title={t('services:archiveSection.restore')}
                >
                  <ArrowUturnLeftIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={async () => { if (await confirm({ title: t('services:archiveSection.deleteService'), message: permanentDeleteMessage(service), confirmLabel: t('common:delete'), variant: 'danger' })) permanentDeleteMutation.mutate(service.id); }}
                  disabled={permanentDeleteMutation.isPending}
                  className="p-1.5 text-red-400 hover:bg-red-500/10 rounded"
                  title={t('common:delete')}
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
