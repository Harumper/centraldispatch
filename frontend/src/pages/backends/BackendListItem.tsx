import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CircleStackIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import type { Backend } from '../../types/models';

interface Props { backend: Backend; onCheck?: (id: string) => void; isChecking?: boolean }

export default function BackendListItem({ backend: b, onCheck, isChecking }: Props) {
  const { t } = useTranslation(['backends', 'common', 'nav']);
  const navigate = useNavigate();
  const usageCount = b._count?.services || 0;
  const badges = [
    ...(b.ephemeral ? [{ label: t('backends:ephemeral', { defaultValue: 'temp' }), className: 'bg-amber-500/20 text-amber-300' }] : []),
    ...(usageCount === 0 ? [{ label: t('backends:unused'), className: 'bg-yellow-500/20 text-yellow-400' }] : []),
  ];

  return (
    <DataViewListItem
      onClick={() => navigate(`/backends/${b.id}`)}
      icon={CircleStackIcon}
      iconColor={b.reachable ? 'text-green-400' : 'text-red-400'}
      iconBg={b.reachable ? 'bg-green-500/20' : 'bg-red-500/20'}
      statusDot={b.reachable ? 'green' : 'red'}
      borderColor={b.reachable ? 'border-green-500/30' : 'border-red-500/30'}
      title={b.name}
      badges={badges}
      meta={[
        b.host,
        `${usageCount} ${t('nav:services', 'services')}`,
        `${t('common:time.lastChecked')}: ${b.lastCheckedAt ? formatDate(b.lastCheckedAt) : t('common:time.never')}`,
      ]}
      detailTo={`/backends/${b.id}`}
      primaryAction={onCheck ? { label: t('backends:check', 'Check'), icon: ArrowPathIcon, onClick: () => onCheck(b.id), disabled: isChecking, spinning: isChecking } : undefined}
    />
  );
}
