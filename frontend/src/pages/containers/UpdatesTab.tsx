// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import {
  ArrowsRightLeftIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  XCircleIcon,
  InformationCircleIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import type { ContainerUpdateConfig, ContainerUpdateLog } from '../../types';
import { useConfirm } from '../../hooks/useConfirm';
import { formatDate, formatDateTime, formatTime } from '../../utils/formatDate';

interface UpdateStatusData {
  config?: ContainerUpdateConfig;
  pendingUpdates?: number;
  pendingInstances?: Array<{
    instanceId: string;
    instanceName: string;
    checkedAt: string;
  }>;
  instances?: {
    total?: number;
    running?: number;
  };
}

interface UpdateLogsData {
  logs: ContainerUpdateLog[];
  total: number;
}

interface UpdatesTabProps {
  updateStatus: UpdateStatusData | undefined;
  updateLogs: UpdateLogsData | undefined;
  onStartUpdate: (instanceId: string, instanceName: string) => void;
}

export default function UpdatesTab({ updateStatus, updateLogs, onStartUpdate }: UpdatesTabProps) {
  const { t } = useTranslation(['containers', 'common']);
  const confirm = useConfirm();
  return (
    <div className="space-y-6">
      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <ArrowsRightLeftIcon className="h-5 w-5 text-link" />
            <span className="text-sm text-content-secondary">{t('containers:updates.autoUpdate')}</span>
          </div>
          <div className="text-2xl font-bold text-content-primary">
            {updateStatus?.config?.enabled ? t('common:enabled') : t('common:disabled')}
          </div>
          <p className="text-xs text-content-muted mt-1">
            {updateStatus?.config?.autoUpdate ? t('containers:updates.autoApplyOn') : t('containers:updates.manualApply')}
          </p>
        </div>
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <ClockIcon className="h-5 w-5 text-blue-400" />
            <span className="text-sm text-content-secondary">{t('containers:updates.schedule')}</span>
          </div>
          <div className="text-lg font-mono text-content-primary">
            {updateStatus?.config?.checkSchedule || t('containers:updates.notSet')}
          </div>
          <p className="text-xs text-content-muted mt-1">
            {t('containers:updates.lastCheck', { date: formatDateTime(updateStatus?.config?.lastCheckAt) })}
          </p>
        </div>
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <ExclamationTriangleIcon className="h-5 w-5 text-amber-400" />
            <span className="text-sm text-content-secondary">{t('containers:updates.pendingTitle')}</span>
          </div>
          <div className="text-2xl font-bold text-amber-400">{updateStatus?.pendingUpdates || 0}</div>
          <p className="text-xs text-content-muted mt-1">{t('containers:updates.monitored', { count: updateStatus?.instances?.total || 0 })}</p>
        </div>
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircleIcon className="h-5 w-5 text-green-400" />
            <span className="text-sm text-content-secondary">{t('containers:updates.lastUpdate')}</span>
          </div>
          <div className="text-sm text-content-primary">
            {formatDateTime(updateStatus?.config?.lastUpdateAt)}
          </div>
          <p className="text-xs text-content-muted mt-1">{t('containers:updates.runningCount', { count: updateStatus?.instances?.running || 0 })}</p>
        </div>
      </div>

      {/* Pending Updates */}
      {updateStatus?.pendingInstances && updateStatus.pendingInstances.length > 0 && (
        <div className="bg-amber-500/10 border border-warning-border rounded-xl p-4">
          <h3 className="text-lg font-semibold text-amber-400 mb-3 flex items-center gap-2">
            <ExclamationTriangleIcon className="h-5 w-5" />
            {t('containers:updates.pendingAvailable')}
          </h3>
          <div className="space-y-2">
            {updateStatus.pendingInstances.map((pending) => (
              <div key={pending.instanceId} className="flex items-center justify-between bg-surface-secondary/50 rounded-lg p-3">
                <div>
                  <span className="text-content-primary font-medium">{pending.instanceName}</span>
                  <span className="text-content-muted text-sm ml-2">{t('containers:updates.checked', { date: formatDateTime(pending.checkedAt) })}</span>
                </div>
                <button
                  onClick={async () => {
                    if (await confirm({ title: t('containers:updates.updateInstanceTitle'), message: t('containers:updates.updateInstanceConfirm', { name: pending.instanceName }), confirmLabel: t('common:update'), variant: 'warning' })) {
                      onStartUpdate(pending.instanceId, pending.instanceName);
                    }
                  }}
                  className="px-3 py-1.5 bg-warning-bg text-amber-400 rounded-lg hover:bg-amber-500/30 text-sm font-medium"
                >
                  {t('containers:pendingUpdates.applyUpdate')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Update Logs Table */}
      <div className="bg-surface-secondary rounded-xl border border-border">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <h3 className="text-lg font-semibold text-content-primary flex items-center gap-2">
            <DocumentTextIcon className="h-5 w-5 text-content-secondary" />
            {t('containers:updates.history')}
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-content-muted">{t('containers:updates.autoRefresh')}</span>
            <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
          </div>
        </div>

        {updateLogs?.logs && updateLogs.logs.length > 0 ? (
          <div className="divide-y divide-gray-700">
            {updateLogs.logs.map((log) => (
              <div key={log.id} className="p-4 hover:bg-surface-tertiary/30 transition-colors">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    {log.success === true ? (
                      <CheckCircleIcon className="h-5 w-5 text-green-400 mt-0.5 flex-shrink-0" />
                    ) : log.success === false ? (
                      <XCircleIcon className="h-5 w-5 text-red-400 mt-0.5 flex-shrink-0" />
                    ) : log.updateAvailable ? (
                      <ExclamationTriangleIcon className="h-5 w-5 text-amber-400 mt-0.5 flex-shrink-0" />
                    ) : (
                      <InformationCircleIcon className="h-5 w-5 text-blue-400 mt-0.5 flex-shrink-0" />
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-content-primary font-medium">{log.instanceName}</span>
                        {log.updateAvailable && !log.updateApplied && (
                          <span className="px-2 py-0.5 text-xs bg-warning-bg text-amber-400 rounded">{t('containers:updates.badgeAvailable')}</span>
                        )}
                        {log.updateApplied && log.success && (
                          <span className="px-2 py-0.5 text-xs bg-success-bg text-green-400 rounded">{t('containers:updates.badgeApplied')}</span>
                        )}
                        {log.updateApplied && log.success === false && (
                          <span className="px-2 py-0.5 text-xs bg-danger-bg text-red-400 rounded">{t('containers:updates.badgeFailed')}</span>
                        )}
                      </div>
                      <div className="text-sm text-content-secondary mt-1">
                        {t('containers:updates.image')} <span className="font-mono text-neutral">{log.currentImage}</span>
                      </div>
                      {log.currentDigest && (
                        <div className="text-xs text-content-muted mt-1 font-mono truncate max-w-md">
                          {t('containers:updates.local')} {log.currentDigest?.substring(0, 20)}...
                        </div>
                      )}
                      {log.newDigest && log.updateAvailable && (
                        <div className="text-xs text-amber-400/70 mt-0.5 font-mono truncate max-w-md">
                          {t('containers:updates.remote')} {log.newDigest?.substring(0, 20)}...
                        </div>
                      )}
                      {log.error && <div className="text-sm text-red-400 mt-1">{log.error}</div>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-content-muted">{formatDate(log.checkedAt)}</div>
                    <div className="text-xs text-content-muted">{formatTime(log.checkedAt)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 text-center">
            <DocumentTextIcon className="h-12 w-12 text-gray-600 mx-auto mb-3" />
            <p className="text-content-secondary">{t('containers:updates.noLogs')}</p>
            <p className="text-sm text-content-muted mt-1">{t('containers:updates.noLogsHint')}</p>
          </div>
        )}

        {updateLogs && updateLogs.total > (updateLogs.logs?.length || 0) && (
          <div className="p-3 border-t border-border text-center">
            <span className="text-sm text-content-muted">{t('containers:updates.showing', { shown: updateLogs.logs.length, total: updateLogs.total })}</span>
          </div>
        )}
      </div>
    </div>
  );
}
