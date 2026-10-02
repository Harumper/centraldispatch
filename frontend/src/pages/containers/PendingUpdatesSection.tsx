// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { containerUpdatesApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import {
  ExclamationTriangleIcon,
  ArrowUpCircleIcon,
} from '@heroicons/react/24/outline';
import { formatDateTime } from '../../utils/formatDate';

interface PendingInstance {
  instanceId: string;
  instanceName: string;
  checkedAt: string;
}

interface UpdateStatusData {
  pendingUpdates?: number;
  pendingInstances?: PendingInstance[];
}

interface PendingUpdatesSectionProps {
  onStartUpdate: (instanceId: string, instanceName: string) => void;
}

export default function PendingUpdatesSection({ onStartUpdate }: PendingUpdatesSectionProps) {
  const { t } = useTranslation(['containers', 'common']);
  const confirm = useConfirm();

  const { data: updateStatus } = useQuery<UpdateStatusData>({
    queryKey: ['container-update-status'],
    queryFn: () => containerUpdatesApi.getStatus().then((r) => r.data),
    refetchInterval: 30000,
  });

  if (!updateStatus?.pendingUpdates || updateStatus.pendingUpdates === 0) {
    return null;
  }

  return (
    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-5">
      <h3 className="text-lg font-semibold text-amber-400 mb-3 flex items-center gap-2">
        <ExclamationTriangleIcon className="h-5 w-5" />
        {updateStatus.pendingUpdates} {t('containers:pendingUpdates.title')}
      </h3>
      <div className="space-y-2">
        {updateStatus.pendingInstances?.map((pending) => (
          <div key={pending.instanceId} className="flex items-center justify-between bg-surface-secondary/50 rounded-lg p-3">
            <div>
              <span className="text-content-primary font-medium">{pending.instanceName}</span>
              <span className="text-content-muted text-sm ml-2">
                Checked: {formatDateTime(pending.checkedAt)}
              </span>
            </div>
            <button
              onClick={async () => {
                if (await confirm({
                  title: 'Update Instance',
                  message: `Update ${pending.instanceName} to the latest version?`,
                  confirmLabel: 'Update',
                  variant: 'warning',
                })) {
                  onStartUpdate(pending.instanceId, pending.instanceName);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 text-amber-400 rounded-lg hover:bg-amber-500/30 transition-colors text-sm font-medium"
            >
              <ArrowUpCircleIcon className="h-4 w-4" />
              {t('containers:pendingUpdates.applyUpdate')}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
