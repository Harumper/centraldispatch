// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CircleStackIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { Backend } from '../../types/models';
import { reachabilityClasses } from '../../lib/backendReachability';

export default function BackendGridItem({ backend: b }: { backend: Backend }) {
  const { t } = useTranslation(['backends', 'nav']);
  const navigate = useNavigate();
  const usageCount = b._count?.services || 0;
  const rc = reachabilityClasses(b);

  return (
    <DataViewGridItem
      onClick={() => navigate(`/backends/${b.id}`)}
      icon={CircleStackIcon}
      iconColor={rc.iconColor}
      iconBg={rc.iconBg}
      statusDot={rc.statusDot}
      borderColor={rc.borderColor}
      title={b.name}
      subtitle={b.host}
      tags={b.tags}
      footerLeft={`${usageCount} ${t('nav:services', 'services')}`}
      footerRight={usageCount === 0 ? t('backends:unused') : undefined}
    />
  );
}
