import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DataViewActions from '../../components/DataView/DataViewActions';
import { channelTypeIcons, channelTypeColors } from './constants';
import type { NotificationChannel } from '../../types/models';

export default function ChannelListItem({ channel: c }: { channel: NotificationChannel }) {
  const { t } = useTranslation(['notifications', 'common']);
  const navigate = useNavigate();
  const Icon = channelTypeIcons[c.type];
  const colorClass = channelTypeColors[c.type];

  return (
    <div
      onClick={() => navigate(`/notifications/${c.id}`)}
      className="bg-surface-secondary rounded-xl p-5 border border-border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4"
    >
      <div className={`p-2.5 rounded-lg flex-shrink-0 ${colorClass}`}>
        <Icon className="h-5 w-5" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-content-primary truncate">{c.name}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${colorClass}`}>{c.type}</span>
          {c.enabled ? (
            <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-400">{t('common:status.active')}</span>
          ) : (
            <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{t('common:disabled')}</span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          <span>{t('notifications:eventsSubscribed')}: {c.events?.length || 0}</span>
          {c.description && <><span>·</span><span className="truncate">{c.description}</span></>}
        </div>
      </div>

      <DataViewActions detailTo={`/notifications/${c.id}`} />
    </div>
  );
}
