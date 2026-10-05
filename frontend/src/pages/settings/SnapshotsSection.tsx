// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { snapshotApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import {
  ArchiveBoxIcon, ArrowPathIcon, TrashIcon, PlusIcon,
  ArrowDownTrayIcon, ArrowUpTrayIcon, LockClosedIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { formatDateTime } from '../../utils/formatDate';

type SnapshotLevel = 'metadata' | 'config' | 'full';

interface SnapshotItem {
  name: string;
  path: string;
  timestamp: string;
  size: number;
  level: string;
  stats: {
    instances: number;
    domains: number;
    services: number;
    routes: number;
    users: number;
    ovhCredentials: number;
  };
}

interface RestoreStats {
  domains: { created: number; skipped: number };
  services: { created: number; skipped: number };
  routes: { created: number; skipped: number };
}

interface RestoreErrorBody {
  error?: string;
  requiresConfirmation?: boolean;
  existing?: { instances: number; domains: number; services: number; routes: number };
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}


const LEVEL_BADGES: Record<string, { label: string; cls: string; icon?: boolean }> = {
  full: { label: 'full', cls: 'bg-red-500/20 text-red-300', icon: true },
  config: { label: 'config', cls: 'bg-amber-500/20 text-amber-300' },
  metadata: { label: 'metadata', cls: 'bg-sky-500/20 text-sky-300' },
};

export default function SnapshotsSection() {
  const { t } = useTranslation(['settings', 'common']);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [createLevel, setCreateLevel] = useState<SnapshotLevel>('full');
  const fileInput = useRef<HTMLInputElement>(null);

  const { data: snapshots, isLoading } = useQuery<SnapshotItem[]>({
    queryKey: ['snapshots'],
    queryFn: () => snapshotApi.list().then((r: AxiosResponse) => r.data),
  });

  const createMut = useMutation({
    mutationFn: (level: SnapshotLevel) => snapshotApi.create(level),
    onSuccess: (r: AxiosResponse<SnapshotItem>) => {
      toast.success(t('settings:snapshots.created', { level: r.data.level }));
      qc.invalidateQueries({ queryKey: ['snapshots'] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || t('settings:snapshots.createFailed')),
  });

  const restoreMut = useMutation({
    mutationFn: ({ name, confirmed }: { name: string; confirmed?: boolean }) => snapshotApi.restore(name, { confirmed }),
    onSuccess: (r: AxiosResponse<{ stats: RestoreStats }>) => {
      const s = r.data.stats;
      toast.success(t('settings:snapshots.restored', { domains: s.domains.created, services: s.services.created, routes: s.routes.created }));
      qc.invalidateQueries({ queryKey: ['domains'] });
      qc.invalidateQueries({ queryKey: ['services'] });
      qc.invalidateQueries({ queryKey: ['routes'] });
      qc.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: async (e: AxiosError<RestoreErrorBody>, vars) => {
      const body = e.response?.data;
      // 409: the target database is not empty. A restore is designed for an
      // empty database — warn with the real counts and ask before proceeding.
      if (e.response?.status === 409 && body?.requiresConfirmation && body.existing) {
        const x = body.existing;
        if (await confirm({
          title: t('settings:snapshots.dbNotEmptyTitle'),
          message: t('settings:snapshots.dbNotEmptyMessage', { instances: x.instances, domains: x.domains, services: x.services, routes: x.routes, name: vars.name }),
          confirmLabel: t('settings:snapshots.restoreAnyway'),
          variant: 'danger',
        })) restoreMut.mutate({ name: vars.name, confirmed: true });
        return;
      }
      toast.error(body?.error || t('settings:snapshots.restoreFailed'));
    },
  });

  const deleteMut = useMutation({
    mutationFn: (name: string) => snapshotApi.delete(name),
    onSuccess: () => {
      toast.success(t('settings:snapshots.deleted'));
      qc.invalidateQueries({ queryKey: ['snapshots'] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || t('settings:snapshots.deleteFailed')),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => snapshotApi.upload(file),
    onSuccess: () => {
      toast.success(t('settings:snapshots.uploaded'));
      qc.invalidateQueries({ queryKey: ['snapshots'] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || t('settings:snapshots.uploadFailed')),
  });

  const handleRestore = async (item: SnapshotItem) => {
    const encrypted = item.level === 'full';
    const messagePieces: string[] = [
      t('settings:snapshots.confirmRestoreQuestion', { name: item.name }),
      t('settings:snapshots.confirmRestoreInfo'),
    ];
    if (encrypted) messagePieces.push(t('settings:snapshots.confirmRestoreEncrypted'));
    if (await confirm({
      title: t('settings:snapshots.confirmRestoreTitle'),
      message: messagePieces.join(' '),
      confirmLabel: t('settings:snapshots.restore'),
    })) restoreMut.mutate({ name: item.name });
  };

  const handleDelete = async (name: string) => {
    if (await confirm({
      title: t('settings:snapshots.confirmDeleteTitle'),
      message: t('settings:snapshots.confirmDeleteMessage', { name }),
      confirmLabel: t('common:delete'),
      variant: 'danger',
    })) deleteMut.mutate(name);
  };

  const handleDownload = (name: string) => {
    window.location.href = snapshotApi.downloadUrl(name);
  };

  const handleUpload = () => fileInput.current?.click();
  const onFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadMut.mutate(file);
    e.target.value = '';
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-content-primary flex items-center">
          <ArchiveBoxIcon className="h-5 w-5 mr-2" />{t('settings:snapshots.title')}
        </h2>
        <div className="flex items-center gap-2">
          <select
            value={createLevel}
            onChange={(e) => setCreateLevel(e.target.value as SnapshotLevel)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500"
          >
            <option value="full">{t('settings:snapshots.levelFull')}</option>
            <option value="config">{t('settings:snapshots.levelConfig')}</option>
            <option value="metadata">{t('settings:snapshots.levelMetadata')}</option>
          </select>
          <button
            onClick={() => createMut.mutate(createLevel)}
            disabled={createMut.isPending}
            className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary text-content-primary rounded-lg transition-colors"
          >
            <PlusIcon className="h-4 w-4 mr-2" />
            {createMut.isPending ? t('common:creating') : t('common:create')}
          </button>
          <button
            onClick={handleUpload}
            disabled={uploadMut.isPending}
            className="flex items-center px-3 py-2 bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors text-sm"
            title={t('settings:snapshots.uploadTitle')}
          >
            <ArrowUpTrayIcon className="h-4 w-4 mr-1.5" />
            {t('settings:snapshots.upload')}
          </button>
          <input ref={fileInput} type="file" accept=".tar.gz,application/gzip" className="hidden" onChange={onFilePicked} />
        </div>
      </div>
      <p className="text-sm text-content-secondary mb-4">
        {t('settings:snapshots.intro')}
      </p>

      {isLoading ? (
        <div className="text-content-muted py-8 text-center">{t('common:loading')}</div>
      ) : !snapshots || snapshots.length === 0 ? (
        <div className="text-content-muted py-8 text-center bg-surface-tertiary/30 rounded-lg">
          {t('settings:snapshots.empty')}
        </div>
      ) : (
        <div className="space-y-2">
          {snapshots.map((s) => {
            const badge = LEVEL_BADGES[s.level] || LEVEL_BADGES.full;
            return (
              <div key={s.name} className="flex items-center gap-3 p-4 bg-surface-tertiary/50 border border-border-secondary rounded-lg">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-2 py-0.5 rounded font-medium flex items-center gap-1 ${badge.cls}`}>
                      {badge.icon && <LockClosedIcon className="h-3 w-3" />}
                      {badge.label}
                    </span>
                    <div className="text-content-primary font-mono text-sm truncate">{s.name}</div>
                  </div>
                  <div className="text-xs text-content-secondary mt-1">
                    {formatDateTime(s.timestamp)} · {formatBytes(s.size)} · {t('settings:snapshots.meta', { domains: s.stats.domains, services: s.stats.services, routes: s.stats.routes })}
                    {s.level === 'full' && ` · ${t('settings:snapshots.metaFull', { users: s.stats.users, creds: s.stats.ovhCredentials })}`}
                  </div>
                </div>
                <button
                  onClick={() => handleDownload(s.name)}
                  className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors"
                  title={t('settings:snapshots.downloadTitle')}
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleRestore(s)}
                  disabled={restoreMut.isPending}
                  className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors"
                >
                  <ArrowPathIcon className="h-4 w-4 mr-1.5" />{t('settings:snapshots.restore')}
                </button>
                <button
                  onClick={() => handleDelete(s.name)}
                  disabled={deleteMut.isPending}
                  className="flex items-center px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
