// SPDX-License-Identifier: AGPL-3.0-or-later
import { ArrowUpCircleIcon } from '@heroicons/react/24/outline';
import { useConfirm } from '../../hooks/useConfirm';
import type { AutoUpdatesRun } from './useAutoUpdatesRun';

interface PendingInstance { instanceId: string; instanceName: string }

interface UpdateAllRowProps {
  /** Instances the last check reported as update-available (status.pendingInstances). */
  pendingInstances: PendingInstance[];
  run: AutoUpdatesRun;
  disabled?: boolean;
}

function buildUpdateAllMessage(names: string[]): string {
  const list = names.map(n => `• ${n}`).join('\n');
  return `This will update ${names.length} instance(s) reported as update-available by the last check:\n${list}\n\n`
    + 'Containers are recreated one at a time (sequential): each instance goes down briefly while its container is pulled, '
    + 'stopped and recreated (health check + rollback on failure). Instances already up to date are not touched.\n\n'
    + 'This manual action ignores the master switch, per-instance opt-in and the maintenance window. '
    + 'Traefik only — WAF sidecars are not updated here (they follow their dispatcher redeploy).';
}

/**
 * Manual "update all" — every instance with an available update, sequentially,
 * through the same background job as "Run". Confirmation lists the targets.
 */
export default function UpdateAllRow({ pendingInstances, run, disabled }: UpdateAllRowProps) {
  const confirm = useConfirm();
  const names = pendingInstances.map(p => p.instanceName);
  const nothingToDo = names.length === 0;

  const handleClick = async () => {
    const ok = await confirm({
      title: `Update all (${names.length})`,
      message: buildUpdateAllMessage(names),
      confirmLabel: `Update ${names.length} instance(s)`,
      variant: 'warning',
    });
    if (ok) run.mutate();
  };

  return (
    <div className="flex items-center justify-between py-2 border-t border-border pt-4">
      <div className="pr-4">
        <p className="text-content-primary">Update all instances with an available update</p>
        <p className="text-content-secondary text-sm">
          {nothingToDo
            ? 'No update pending — run a check first.'
            : `${names.length} instance(s) pending: ${names.join(', ')}. Sequential recreate; ignores master switch, opt-in and maintenance window. Traefik only (WAF sidecars follow their dispatcher).`}
        </p>
      </div>
      <button onClick={handleClick} disabled={disabled || nothingToDo}
        className="flex items-center gap-1 px-3 py-1.5 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white text-sm disabled:opacity-50 whitespace-nowrap">
        <ArrowUpCircleIcon className="h-4 w-4" />
        {run.isPending ? (run.progressLabel ?? 'Updating…') : `Update all${nothingToDo ? '' : ` (${names.length})`}`}
      </button>
    </div>
  );
}
