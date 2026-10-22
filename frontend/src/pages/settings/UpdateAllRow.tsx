// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ArrowUpCircleIcon } from '@heroicons/react/24/outline';
import { useConfirm } from '../../hooks/useConfirm';
import type { AutoUpdatesRun } from './useAutoUpdatesRun';
import { BTN_PRIMARY } from '../../lib/ui';

interface PendingInstance { instanceId: string; instanceName: string }

interface UpdateAllRowProps {
  /** Instances the last check reported as update-available (status.pendingInstances). */
  pendingInstances: PendingInstance[];
  run: AutoUpdatesRun;
  disabled?: boolean;
}

/**
 * Manual "update all" — every instance with an available update, sequentially,
 * through the same background job as "Run". Confirmation lists the targets.
 */
export default function UpdateAllRow({ pendingInstances, run, disabled }: UpdateAllRowProps) {
  const { t } = useTranslation(['settings']);
  const confirm = useConfirm();
  const names = pendingInstances.map(p => p.instanceName);
  const nothingToDo = names.length === 0;

  const handleClick = async () => {
    const ok = await confirm({
      title: t('settings:updates.updateAllConfirmTitle', { count: names.length }),
      message: t('settings:updates.updateAllConfirmMessage', { count: names.length, list: names.map(n => `• ${n}`).join('\n') }),
      confirmLabel: t('settings:updates.updateAllConfirmLabel', { count: names.length }),
      variant: 'warning',
    });
    if (ok) run.mutate();
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-content-secondary">
          {nothingToDo
            ? t('settings:updates.updateAllNoPending')
            : t('settings:updates.updateAllPending', { count: names.length, names: names.join(', ') })}
        </p>
      </div>
      <button onClick={handleClick} disabled={disabled || nothingToDo}
        className={`${BTN_PRIMARY} text-sm inline-flex items-center gap-1 whitespace-nowrap`}>
        <ArrowUpCircleIcon className="h-4 w-4" />
        {run.isPending
          ? (run.progressLabel ?? t('settings:updates.updating'))
          : (nothingToDo ? t('settings:updates.updateAllButton') : t('settings:updates.updateAllButtonCount', { count: names.length }))}
      </button>
    </div>
  );
}
