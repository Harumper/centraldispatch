import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { channelTypeIcons, channelTypeColors } from './constants';
import type { NotificationChannel } from '../../types/models';

export default function ChannelGridItem({ channel: c }: { channel: NotificationChannel }) {
  const { t } = useTranslation(['notifications', 'common']);
  const navigate = useNavigate();
  const Icon = channelTypeIcons[c.type];
  const colorClass = channelTypeColors[c.type];

  return (
    <div
      onClick={() => navigate(`/notifications/${c.id}`)}
      className="bg-surface-secondary rounded-xl p-5 border border-border transition-colors cursor-pointer hover:border-border-secondary"
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-lg ${colorClass}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{c.name}</p>
          <p className="text-xs text-content-muted">{c.type}</p>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-content-muted">
        <span>{c.events?.length || 0} events</span>
        {c.enabled ? (
          <span className="px-1.5 py-0.5 rounded bg-green-500/20 text-green-400">{t('common:status.active')}</span>
        ) : (
          <span className="px-1.5 py-0.5 rounded bg-surface-tertiary text-content-secondary">{t('common:disabled')}</span>
        )}
      </div>
    </div>
  );
}
