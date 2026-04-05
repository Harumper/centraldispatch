import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';
import type { AxiosResponse, AxiosError } from 'axios';

interface ArchivedSectionProps {
  isExpanded: boolean;
  onToggle: () => void;
}

export default function ArchivedSection({ isExpanded, onToggle }: ArchivedSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const { data: archivedServices } = useQuery<Service[]>({
    queryKey: ['services-archived'],
    queryFn: () => serviceApi.getArchivedServices().then((res: AxiosResponse) => res.data),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => serviceApi.restoreService(id),
    onSuccess: () => {
      toast.success('Service restored');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['services-archived'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to restore');
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: (id: string) => serviceApi.permanentDeleteService(id),
    onSuccess: () => {
      toast.success('Service permanently deleted');
      queryClient.invalidateQueries({ queryKey: ['services-archived'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to delete');
    },
  });

  if (!archivedServices || archivedServices.length === 0) return null;

  return (
    <div className="mt-6">
      <div
        className="flex items-center gap-2 p-4 bg-gray-800 rounded-xl border border-gray-700 cursor-pointer hover:border-gray-600"
        onClick={onToggle}
      >
        <ArchiveBoxIcon className="h-5 w-5 text-amber-400" />
        <span className="text-white font-medium">{t('services:archive')}</span>
        <span className="text-xs text-gray-500">({archivedServices.length})</span>
        <span className="text-xs text-gray-600 ml-auto">Auto-purged after 30 days</span>
      </div>
      {isExpanded && (
        <div className="mt-2 space-y-2">
          {archivedServices.map((service) => (
            <div key={service.id} className="flex items-center justify-between p-3 bg-gray-800/50 rounded-lg border border-gray-700/50">
              <div>
                <span className="text-gray-400">{service.name}</span>
                <span className="text-xs text-gray-600 ml-2">
                  archived {service.archivedAt ? new Date(service.archivedAt).toLocaleDateString() : ''}
                </span>
                {service.backends?.[0] && (
                  <span className="text-xs text-gray-600 ml-2 font-mono">{service.backends[0].url}</span>
                )}
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => restoreMutation.mutate(service.id)}
                  disabled={restoreMutation.isPending}
                  className="p-1.5 text-green-400 hover:bg-green-500/10 rounded"
                  title="Restore"
                >
                  <ArrowUturnLeftIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={async () => { if (await confirm({ title: 'Delete Service', message: 'Permanently delete this service?', confirmLabel: 'Delete', variant: 'danger' })) permanentDeleteMutation.mutate(service.id); }}
                  disabled={permanentDeleteMutation.isPending}
                  className="p-1.5 text-red-400 hover:bg-red-500/10 rounded"
                  title="Delete permanently"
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
