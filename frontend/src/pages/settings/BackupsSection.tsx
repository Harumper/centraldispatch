import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { systemApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import { ArchiveBoxIcon, ArrowPathIcon, TrashIcon, PlusIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';

interface BackupItem {
  name: string;
  timestamp: string;
  size: number;
  stats: { instances: number; domains: number; routes: number };
}

interface RestoreStats {
  domainsCreated: number; domainsSkipped: number;
  servicesCreated: number; servicesSkipped: number;
  routesCreated: number; routesSkipped: number;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

export default function BackupsSection() {
  const qc = useQueryClient();
  const confirm = useConfirm();

  const { data: backups, isLoading } = useQuery<BackupItem[]>({
    queryKey: ['backups'],
    queryFn: () => systemApi.getBackups().then((r: AxiosResponse) => r.data),
  });

  const createMut = useMutation({
    mutationFn: () => systemApi.createBackup(),
    onSuccess: () => { toast.success('Backup created'); qc.invalidateQueries({ queryKey: ['backups'] }); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Backup failed'),
  });

  const restoreMut = useMutation({
    mutationFn: (name: string) => systemApi.restoreBackup(name),
    onSuccess: (r: AxiosResponse<{ stats: RestoreStats }>) => {
      const s = r.data.stats;
      toast.success(`Restored: ${s.domainsCreated} domains, ${s.servicesCreated} services, ${s.routesCreated} routes`);
      qc.invalidateQueries({ queryKey: ['domains'] });
      qc.invalidateQueries({ queryKey: ['services'] });
      qc.invalidateQueries({ queryKey: ['routes'] });
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Restore failed'),
  });

  const deleteMut = useMutation({
    mutationFn: (name: string) => systemApi.deleteBackup(name),
    onSuccess: () => { toast.success('Backup deleted'); qc.invalidateQueries({ queryKey: ['backups'] }); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Delete failed'),
  });

  const handleRestore = async (name: string) => {
    if (await confirm({
      title: 'Restore backup',
      message: `Restore "${name}"? Missing domains, services, and routes will be re-created. Existing records are kept unchanged.`,
      confirmLabel: 'Restore',
    })) restoreMut.mutate(name);
  };

  const handleDelete = async (name: string) => {
    if (await confirm({
      title: 'Delete backup',
      message: `Permanently delete "${name}"?`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })) deleteMut.mutate(name);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-content-primary flex items-center">
          <ArchiveBoxIcon className="h-5 w-5 mr-2" />Backups
        </h2>
        <button onClick={() => createMut.mutate()} disabled={createMut.isPending}
          className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary text-content-primary rounded-lg transition-colors">
          <PlusIcon className="h-4 w-4 mr-2" />{createMut.isPending ? 'Creating...' : 'Create backup'}
        </button>
      </div>
      <p className="text-sm text-content-secondary mb-4">
        Automatic daily backups run at 2 AM. Restore in merge mode: only missing records are re-created, existing ones are left untouched.
      </p>

      {isLoading ? (
        <div className="text-content-muted py-8 text-center">Loading...</div>
      ) : !backups || backups.length === 0 ? (
        <div className="text-content-muted py-8 text-center bg-surface-tertiary/30 rounded-lg">
          No backups yet.
        </div>
      ) : (
        <div className="space-y-2">
          {backups.map((b) => (
            <div key={b.name} className="flex items-center gap-4 p-4 bg-surface-tertiary/50 border border-border-secondary rounded-lg">
              <div className="flex-1 min-w-0">
                <div className="text-content-primary font-mono text-sm truncate">{b.name}</div>
                <div className="text-xs text-content-secondary mt-1">
                  {formatDate(b.timestamp)} · {formatBytes(b.size)} · {b.stats.instances} instances · {b.stats.domains} domains · {b.stats.routes} routes
                </div>
              </div>
              <button onClick={() => handleRestore(b.name)} disabled={restoreMut.isPending}
                className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
                <ArrowPathIcon className="h-4 w-4 mr-1.5" />Restore
              </button>
              <button onClick={() => handleDelete(b.name)} disabled={deleteMut.isPending}
                className="flex items-center px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/20 rounded-lg transition-colors">
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
