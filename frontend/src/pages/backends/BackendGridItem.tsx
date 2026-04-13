import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { Backend } from '../../types/models';

export default function BackendGridItem({ backend: b }: { backend: Backend }) {
  const { t } = useTranslation(['backends', 'nav']);
  const navigate = useNavigate();
  const usageCount = b._count?.services || 0;

  return (
    <DataViewGridItem
      onClick={() => navigate(`/backends/${b.id}`)}
      icon={ServerStackIcon}
      iconColor={b.reachable ? 'text-green-400' : 'text-red-400'}
      iconBg={b.reachable ? 'bg-green-500/20' : 'bg-red-500/20'}
      statusDot={b.reachable ? 'green' : 'red'}
      borderColor={b.reachable ? 'border-green-500/30' : 'border-red-500/30'}
      title={b.name}
      subtitle={b.host}
      tags={b.tags}
      footerLeft={`${usageCount} ${t('nav:services', 'services')}`}
      footerRight={usageCount === 0 ? t('backends:unused') : undefined}
    />
  );
}
