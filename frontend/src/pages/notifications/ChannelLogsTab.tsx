// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { notificationsApi } from '../../services/api';
import { formatDate } from '../../utils/formatDate';
import type { NotificationLog } from '../../types/models';

interface LogsResponse {
  logs: NotificationLog[];
}

interface ChannelLogsTabProps {
  channelId: string;
}

export default function ChannelLogsTab({ channelId }: ChannelLogsTabProps) {
  const { t } = useTranslation(['notifications', 'common']);
  const { data, isLoading } = useQuery<LogsResponse>({
    queryKey: ['notification-logs', channelId],
    queryFn: () => notificationsApi.getLogs({ channelId, limit: 50 }).then((r) => r.data),
  });

  const logs = data?.logs || [];

  return (
    <div>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-6">{t('notifications:logs.recentLogs')}</h3>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center py-12 text-content-muted">
          <p>{t('notifications:logs.noLogs')}</p>
          <p className="text-sm mt-1">{t('notifications:logs.noLogsHint')}</p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {logs.map((log) => (
            <div key={log.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
              {log.success ? (
                <CheckCircleIcon className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" />
              ) : (
                <XCircleIcon className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-content-primary truncate">{log.subject}</span>
                  <span className="text-xs text-content-muted flex-shrink-0">{formatDate(log.createdAt)}</span>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-content-muted">{log.event.replace(/_/g, ' ')}</span>
                  {log.recipient && (
                    <span className="text-xs text-content-muted font-mono">{log.recipient}</span>
                  )}
                </div>
                {log.error && (
                  <p className="text-xs text-red-400 mt-1 bg-red-500/10 p-2 rounded">{log.error}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
