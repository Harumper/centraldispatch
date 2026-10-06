// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CircleStackIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import type { Backend } from '../../types/models';
import { reachabilityClasses } from '../../lib/backendReachability';
import { useBackendLocation } from './useBackendLocation';

interface Props { backend: Backend; onCheck?: (id: string) => void; isChecking?: boolean }

export default function BackendListItem({ backend: b, onCheck, isChecking }: Props) {
  const { t } = useTranslation(['backends', 'common', 'nav']);
  const navigate = useNavigate();
  const usageCount = b._count?.services || 0;
  const rc = reachabilityClasses(b);
  const location = useBackendLocation(b);
  const badges = [
    ...(location ? [location] : []),
    ...(b.ephemeral ? [{ label: t('backends:ephemeral', { defaultValue: 'temp' }), className: 'bg-amber-500/20 text-amber-300' }] : []),
    ...(usageCount === 0 ? [{ label: t('backends:unused'), className: 'bg-yellow-500/20 text-yellow-400' }] : []),
  ];

  return (
    <DataViewListItem
      onClick={() => navigate(`/backends/${b.id}`)}
      icon={CircleStackIcon}
      iconColor={rc.iconColor}
      iconBg={rc.iconBg}
      statusDot={rc.statusDot}
      borderColor={rc.borderColor}
      title={b.name}
      badges={badges}
      meta={[
        b.host,
        `${usageCount} ${t('nav:services', 'services')}`,
        rc.state === 'unchecked' ? t('backends:detail.unchecked') : `${t('common:time.lastChecked')}: ${formatDate(b.lastCheckedAt)}`,
      ]}
      detailTo={`/backends/${b.id}`}
      primaryAction={onCheck ? { label: t('backends:check', 'Check'), icon: ArrowPathIcon, onClick: () => onCheck(b.id), disabled: isChecking, spinning: isChecking } : undefined}
    />
  );
}
