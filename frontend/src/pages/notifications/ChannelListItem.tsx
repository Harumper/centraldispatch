// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { channelTypeIcons, channelTypeColors } from './constants';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import type { NotificationChannel } from '../../types/models';

export default function ChannelListItem({ channel: c }: { channel: NotificationChannel }) {
  const { t } = useTranslation(['notifications', 'common']);
  const navigate = useNavigate();

  return (
    <DataViewListItem
      onClick={() => navigate(`/notifications/${c.id}`)}
      icon={channelTypeIcons[c.type]}
      iconBg={channelTypeColors[c.type]}
      title={c.name}
      badges={[
        { label: c.type, className: channelTypeColors[c.type] },
        c.enabled
          ? { label: t('common:status.active'), className: 'bg-green-500/20 text-green-300' }
          : { label: t('common:disabled'), className: 'bg-surface-tertiary text-content-secondary' },
      ]}
      meta={[
        `${t('notifications:eventsSubscribed')}: ${c.events?.length || 0}`,
        ...(c.description ? [c.description] : []),
      ]}
      detailTo={`/notifications/${c.id}`}
    />
  );
}
