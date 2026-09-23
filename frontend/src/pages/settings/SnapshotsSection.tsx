import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { snapshotApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import {
  ArchiveBoxIcon, ArrowPathIcon, TrashIcon, PlusIcon,
  ArrowDownTrayIcon, ArrowUpTrayIcon, LockClosedIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';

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
    localCertificates: number;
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

function formatDate(iso: string): string {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

const LEVEL_BADGES: Record<string, { label: string; cls: string; icon?: boolean }> = {
  full: { label: 'full', cls: 'bg-red-500/20 text-red-300', icon: true },
  config: { label: 'config', cls: 'bg-amber-500/20 text-amber-300' },
  metadata: { label: 'metadata', cls: 'bg-sky-500/20 text-sky-300' },
};

export default function SnapshotsSection() {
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
      toast.success(`Snapshot created (${r.data.level})`);
      qc.invalidateQueries({ queryKey: ['snapshots'] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Snapshot failed'),
  });

  const restoreMut = useMutation({
    mutationFn: ({ name, confirmed }: { name: string; confirmed?: boolean }) => snapshotApi.restore(name, { confirmed }),
    onSuccess: (r: AxiosResponse<{ stats: RestoreStats }>) => {
      const s = r.data.stats;
      toast.success(`Restored: ${s.domains.created} domains, ${s.services.created} services, ${s.routes.created} routes`);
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
          title: 'Database is not empty',
          message: `The database already contains ${x.instances} instance(s), ${x.domains} domain(s), ${x.services} service(s) and ${x.routes} route(s).\n\nA restore is designed for an EMPTY database (disaster recovery / migration). Continuing merges "${vars.name}" into the existing data: missing records are created, existing ones are kept, which can leave an inconsistent state.\n\nContinue anyway?`,
          confirmLabel: 'Restore anyway',
          variant: 'danger',
        })) restoreMut.mutate({ name: vars.name, confirmed: true });
        return;
      }
      toast.error(body?.error || 'Restore failed');
    },
  });

  const deleteMut = useMutation({
    mutationFn: (name: string) => snapshotApi.delete(name),
    onSuccess: () => {
      toast.success('Snapshot deleted');
      qc.invalidateQueries({ queryKey: ['snapshots'] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Delete failed'),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => snapshotApi.upload(file),
    onSuccess: () => {
      toast.success('Snapshot uploaded');
      qc.invalidateQueries({ queryKey: ['snapshots'] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Upload failed'),
  });

  const handleRestore = async (item: SnapshotItem) => {
    const encrypted = item.level === 'full';
    const messagePieces: string[] = [
      `Restore "${item.name}"?`,
      'Missing records will be re-created. Existing records are kept unchanged.',
    ];
    if (encrypted) messagePieces.push('This snapshot is encrypted. The server ENCRYPTION_KEY must match the one used when it was created.');
    if (await confirm({
      title: 'Restore snapshot',
      message: messagePieces.join(' '),
      confirmLabel: 'Restore',
    })) restoreMut.mutate({ name: item.name });
  };

  const handleDelete = async (name: string) => {
    if (await confirm({
      title: 'Delete snapshot',
      message: `Permanently delete "${name}"?`,
      confirmLabel: 'Delete',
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
          <ArchiveBoxIcon className="h-5 w-5 mr-2" />Snapshots
        </h2>
        <div className="flex items-center gap-2">
          <select
            value={createLevel}
            onChange={(e) => setCreateLevel(e.target.value as SnapshotLevel)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500"
          >
            <option value="full">full (encrypted)</option>
            <option value="config">config</option>
            <option value="metadata">metadata</option>
          </select>
          <button
            onClick={() => createMut.mutate(createLevel)}
            disabled={createMut.isPending}
            className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary text-content-primary rounded-lg transition-colors"
          >
            <PlusIcon className="h-4 w-4 mr-2" />
            {createMut.isPending ? 'Creating...' : 'Create'}
          </button>
          <button
            onClick={handleUpload}
            disabled={uploadMut.isPending}
            className="flex items-center px-3 py-2 bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors text-sm"
            title="Upload a snapshot archive"
          >
            <ArrowUpTrayIcon className="h-4 w-4 mr-1.5" />
            Upload
          </button>
          <input ref={fileInput} type="file" accept=".tar.gz,application/gzip" className="hidden" onChange={onFilePicked} />
        </div>
      </div>
      <p className="text-sm text-content-secondary mb-4">
        Automatic daily snapshots run at 2 AM. Levels control what is captured and whether the archive is encrypted at rest
        (full: everything, AES-256-GCM encrypted; config: infrastructure without secrets; metadata: shareable business config).
      </p>

      {isLoading ? (
        <div className="text-content-muted py-8 text-center">Loading...</div>
      ) : !snapshots || snapshots.length === 0 ? (
        <div className="text-content-muted py-8 text-center bg-surface-tertiary/30 rounded-lg">
          No snapshots yet.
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
                    {formatDate(s.timestamp)} · {formatBytes(s.size)} · {s.stats.domains} domains · {s.stats.services} services · {s.stats.routes} routes
                    {s.level === 'full' && ` · ${s.stats.users} users · ${s.stats.ovhCredentials} ovh · ${s.stats.localCertificates} certs`}
                  </div>
                </div>
                <button
                  onClick={() => handleDownload(s.name)}
                  className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors"
                  title="Download archive"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleRestore(s)}
                  disabled={restoreMut.isPending}
                  className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors"
                >
                  <ArrowPathIcon className="h-4 w-4 mr-1.5" />Restore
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
