import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { containerUpdatesApi } from '../../services/api';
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
}

export default function UpdatesTab({ updateStatus, updateLogs }: UpdatesTabProps) {
  const queryClient = useQueryClient();

  return (
    <div className="space-y-6">
      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-2">
            <ArrowsRightLeftIcon className="h-5 w-5 text-primary-400" />
            <span className="text-sm text-gray-400">Auto-Update</span>
          </div>
          <div className="text-2xl font-bold text-white">
            {updateStatus?.config?.enabled ? 'Enabled' : 'Disabled'}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            {updateStatus?.config?.autoUpdate ? 'Auto-apply enabled' : 'Manual apply only'}
          </p>
        </div>
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-2">
            <ClockIcon className="h-5 w-5 text-blue-400" />
            <span className="text-sm text-gray-400">Schedule</span>
          </div>
          <div className="text-lg font-mono text-white">
            {updateStatus?.config?.checkSchedule || 'Not set'}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Last check: {updateStatus?.config?.lastCheckAt ? new Date(updateStatus.config.lastCheckAt).toLocaleString() : 'Never'}
          </p>
        </div>
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-2">
            <ExclamationTriangleIcon className="h-5 w-5 text-amber-400" />
            <span className="text-sm text-gray-400">Pending Updates</span>
          </div>
          <div className="text-2xl font-bold text-amber-400">{updateStatus?.pendingUpdates || 0}</div>
          <p className="text-xs text-gray-500 mt-1">{updateStatus?.instances?.total || 0} instances monitored</p>
        </div>
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircleIcon className="h-5 w-5 text-green-400" />
            <span className="text-sm text-gray-400">Last Update</span>
          </div>
          <div className="text-sm text-white">
            {updateStatus?.config?.lastUpdateAt ? new Date(updateStatus.config.lastUpdateAt).toLocaleString() : 'Never'}
          </div>
          <p className="text-xs text-gray-500 mt-1">{updateStatus?.instances?.running || 0} running instances</p>
        </div>
      </div>

      {/* Pending Updates */}
      {updateStatus?.pendingInstances && updateStatus.pendingInstances.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
          <h3 className="text-lg font-semibold text-amber-400 mb-3 flex items-center gap-2">
            <ExclamationTriangleIcon className="h-5 w-5" />
            Pending Updates Available
          </h3>
          <div className="space-y-2">
            {updateStatus.pendingInstances.map((pending) => (
              <div key={pending.instanceId} className="flex items-center justify-between bg-gray-800/50 rounded-lg p-3">
                <div>
                  <span className="text-white font-medium">{pending.instanceName}</span>
                  <span className="text-gray-500 text-sm ml-2">Checked: {new Date(pending.checkedAt).toLocaleString()}</span>
                </div>
                <button
                  onClick={() => {
                    if (confirm(`Update ${pending.instanceName} to the latest version?`)) {
                      containerUpdatesApi.updateInstance(pending.instanceId)
                        .then(() => {
                          toast.success(`${pending.instanceName} updated successfully`);
                          queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
                          queryClient.invalidateQueries({ queryKey: ['container-update-logs'] });
                          queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
                        })
                        .catch((err: { response?: { data?: { error?: string } } }) => toast.error(err.response?.data?.error || 'Update failed'));
                    }
                  }}
                  className="px-3 py-1.5 bg-amber-500/20 text-amber-400 rounded-lg hover:bg-amber-500/30 text-sm font-medium"
                >
                  Apply Update
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Update Logs Table */}
      <div className="bg-gray-800 rounded-xl border border-gray-700">
        <div className="p-4 border-b border-gray-700 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <DocumentTextIcon className="h-5 w-5 text-gray-400" />
            Update History
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">Auto-refresh every 10s</span>
            <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
          </div>
        </div>

        {updateLogs?.logs && updateLogs.logs.length > 0 ? (
          <div className="divide-y divide-gray-700">
            {updateLogs.logs.map((log) => (
              <div key={log.id} className="p-4 hover:bg-gray-700/30 transition-colors">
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
                        <span className="text-white font-medium">{log.instanceName}</span>
                        {log.updateAvailable && !log.updateApplied && (
                          <span className="px-2 py-0.5 text-xs bg-amber-500/20 text-amber-400 rounded">Update Available</span>
                        )}
                        {log.updateApplied && log.success && (
                          <span className="px-2 py-0.5 text-xs bg-green-500/20 text-green-400 rounded">Applied</span>
                        )}
                        {log.updateApplied && log.success === false && (
                          <span className="px-2 py-0.5 text-xs bg-red-500/20 text-red-400 rounded">Failed</span>
                        )}
                      </div>
                      <div className="text-sm text-gray-400 mt-1">
                        Image: <span className="font-mono text-gray-300">{log.currentImage}</span>
                      </div>
                      {log.currentDigest && (
                        <div className="text-xs text-gray-500 mt-1 font-mono truncate max-w-md">
                          Local: {log.currentDigest?.substring(0, 20)}...
                        </div>
                      )}
                      {log.newDigest && log.updateAvailable && (
                        <div className="text-xs text-amber-400/70 mt-0.5 font-mono truncate max-w-md">
                          Remote: {log.newDigest?.substring(0, 20)}...
                        </div>
                      )}
                      {log.error && <div className="text-sm text-red-400 mt-1">{log.error}</div>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-gray-500">{new Date(log.checkedAt).toLocaleDateString()}</div>
                    <div className="text-xs text-gray-500">{new Date(log.checkedAt).toLocaleTimeString()}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 text-center">
            <DocumentTextIcon className="h-12 w-12 text-gray-600 mx-auto mb-3" />
            <p className="text-gray-400">No update logs yet</p>
            <p className="text-sm text-gray-500 mt-1">Enable automatic updates in Settings to start monitoring</p>
          </div>
        )}

        {updateLogs && updateLogs.total > (updateLogs.logs?.length || 0) && (
          <div className="p-3 border-t border-gray-700 text-center">
            <span className="text-sm text-gray-500">Showing {updateLogs.logs.length} of {updateLogs.total} logs</span>
          </div>
        )}
      </div>
    </div>
  );
}
