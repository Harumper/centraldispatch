// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import {
  CheckCircleIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { channelTypeColors } from './constants';
import { groupEventsByCategory, type NotificationEventOption } from '../../lib/notificationEvents';
import type { NotificationChannel, NotificationLog } from '../../types/models';


interface LogWithChannel extends NotificationLog {
  channel?: Pick<NotificationChannel, 'name' | 'type'>;
}

interface NotificationSidebarProps {
  logs: LogWithChannel[];
  events: NotificationEventOption[];
  expandedLogs: boolean;
  onToggleExpanded: () => void;
  formatDate: (date: string | null | undefined) => string;
}

export default function NotificationSidebar({
  logs,
  events,
  expandedLogs,
  onToggleExpanded,
  formatDate,
}: NotificationSidebarProps) {
  const { t } = useTranslation(['notifications']);
  return (
    <div className="space-y-6">
      {/* Recent logs */}
      <div className="bg-surface-secondary rounded-xl border border-border">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-lg font-medium text-content-primary">{t('notifications:sidebar.recentActivity')}</h3>
          <button
            onClick={onToggleExpanded}
            className="text-xs text-link hover:text-link-hover"
          >
            {expandedLogs ? t('notifications:sidebar.showLess') : t('notifications:sidebar.showAll')}
          </button>
        </div>

        {logs.length > 0 ? (
          <div className="divide-y divide-gray-700">
            {(expandedLogs ? logs : logs.slice(0, 5)).map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-3 p-3"
              >
                {log.success ? (
                  <CheckCircleIcon className="w-4 h-4 text-green-400 flex-shrink-0 mt-0.5" />
                ) : (
                  <XCircleIcon className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-content-primary truncate">{log.subject}</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`px-1.5 py-0.5 text-xs rounded ${channelTypeColors[log.channel?.type || ''] || 'bg-surface-tertiary'}`}>
                      {log.channel?.name || t('notifications:sidebar.unknownChannel')}
                    </span>
                    <span className="text-xs text-content-muted">
                      {formatDate(log.createdAt)}
                    </span>
                  </div>
                  {log.error && (
                    <p className="text-xs text-red-400 mt-1 truncate">{log.error}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center text-content-muted text-sm">
            {t('notifications:sidebar.noRecentActivity')}
          </div>
        )}
      </div>

      {/* Available Event Types */}
      <div className="bg-surface-secondary rounded-xl border border-border p-4">
        <h3 className="text-lg font-medium text-content-primary mb-4">{t('notifications:sidebar.availableEvents')}</h3>
        <div className="space-y-4">
          {groupEventsByCategory(events ?? []).map(([category, categoryEvents]) => (
            <div key={category}>
              <div className="text-xs font-medium text-content-muted uppercase mb-2">
                {category}
              </div>
              <div className="space-y-1">
                {categoryEvents.map((event) => {
                  const eventValue = event.value;
                  return (
                    <div
                      key={eventValue}
                      className="flex items-center gap-2 text-sm text-content-secondary py-1"
                    >
                      <div className="w-1.5 h-1.5 rounded-full bg-border-secondary"></div>
                      {event.label}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
