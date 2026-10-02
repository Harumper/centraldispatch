// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { channelTypeIcons, channelTypeColors } from './constants';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { NotificationChannel } from '../../types/models';

export default function ChannelGridItem({ channel: c }: { channel: NotificationChannel }) {
  const { t } = useTranslation(['notifications', 'common']);
  const navigate = useNavigate();
  const colorClass = channelTypeColors[c.type] || '';
  const [iconColor, iconBg] = colorClass.split(' ');

  const badges = [
    c.enabled
      ? { label: t('common:status.active'), className: 'bg-green-500/20 text-green-400' }
      : { label: t('common:disabled'), className: 'bg-surface-tertiary text-content-secondary' },
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/notifications/${c.id}`)}
      icon={channelTypeIcons[c.type]}
      iconColor={iconColor}
      iconBg={iconBg}
      title={c.name}
      subtitle={c.type}
      badges={badges}
      footerLeft={`${c.events?.length || 0} events`}
    />
  );
}
