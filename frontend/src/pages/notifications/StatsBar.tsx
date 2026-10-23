// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import {
  BellIcon,
  EnvelopeIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';

interface StatsBarProps {
  channels: { total: number; enabled: number };
  logs: { total: number; successful: number; failed: number; successRate: number };
  eventCount: number;
}

export default function StatsBar({ channels, logs, eventCount }: StatsBarProps) {
  const { t } = useTranslation(['notifications']);
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
      <div className="bg-surface-secondary rounded-xl p-4 border border-border">
        <div className="flex items-center gap-2 mb-2">
          <BellIcon className="w-5 h-5 text-link" />
          <div className="text-sm text-content-secondary">{t('notifications:stats.channels')}</div>
        </div>
        <div className="text-2xl font-bold text-content-primary">
          {channels.enabled}/{channels.total}
        </div>
        <div className="text-xs text-content-muted">{t('notifications:stats.enabled')}</div>
      </div>
      <div className="bg-surface-secondary rounded-xl p-4 border border-border">
        <div className="flex items-center gap-2 mb-2">
          <EnvelopeIcon className="w-5 h-5 text-cat-blue-accent" />
          <div className="text-sm text-content-secondary">{t('notifications:stats.sent')}</div>
        </div>
        <div className="text-2xl font-bold text-content-primary">{logs.total}</div>
        <div className="text-xs text-content-muted">{t('notifications:stats.totalNotifications')}</div>
      </div>
      <div className="bg-surface-secondary rounded-xl p-4 border border-border">
        <div className="flex items-center gap-2 mb-2">
          <CheckCircleIcon className="w-5 h-5 text-success" />
          <div className="text-sm text-content-secondary">{t('notifications:stats.successRate')}</div>
        </div>
        <div className="text-2xl font-bold text-success">{logs.successRate}%</div>
        <div className="text-xs text-content-muted">{t('notifications:stats.successful', { count: logs.successful })}</div>
      </div>
      <div className="bg-surface-secondary rounded-xl p-4 border border-border">
        <div className="flex items-center gap-2 mb-2">
          <XCircleIcon className="w-5 h-5 text-danger" />
          <div className="text-sm text-content-secondary">{t('notifications:stats.failed')}</div>
        </div>
        <div className="text-2xl font-bold text-danger">{logs.failed}</div>
        <div className="text-xs text-content-muted">{t('notifications:stats.notifications')}</div>
      </div>
      <div className="bg-surface-secondary rounded-xl p-4 border border-border">
        <div className="flex items-center gap-2 mb-2">
          <ClockIcon className="w-5 h-5 text-cat-amber-accent" />
          <div className="text-sm text-content-secondary">{t('notifications:stats.events')}</div>
        </div>
        <div className="text-2xl font-bold text-cat-amber-accent">{eventCount}</div>
        <div className="text-xs text-content-muted">{t('notifications:stats.eventTypes')}</div>
      </div>
    </div>
  );
}
