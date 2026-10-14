// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { dnsCredentialPath } from '../../lib/dnsCredentialsPaths';
import { useTranslation } from 'react-i18next';
import { CloudIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { OvhCredential } from '../../types/models';

interface OvhCredentialWithCount extends OvhCredential {
  _count?: { domains?: number };
}

export default function OvhGridItem({ credential: c }: { credential: OvhCredentialWithCount }) {
  const { t } = useTranslation(['ovh', 'common']);
  const navigate = useNavigate();

  return (
    <DataViewGridItem
      onClick={() => navigate(dnsCredentialPath(c.id))}
      icon={CloudIcon}
      iconColor={c.isActive ? 'text-green-400' : 'text-red-400'}
      iconBg={c.isActive ? 'bg-success-bg' : 'bg-danger-bg'}
      statusDot={c.isActive ? 'green' : 'red'}
      borderColor={c.isActive ? 'border-success-border' : 'border-danger-border'}
      title={c.name}
      subtitle={c.provider === 'CLOUDFLARE' ? 'Cloudflare' : `OVH · ${c.endpoint ?? 'ovh-eu'}`}
      footerLeft={`${c._count?.domains || 0} ${t('ovh:domainsLinked')}`}
      footerRight={c.lastUsedAt ? formatDate(c.lastUsedAt) : t('common:never')}
    />
  );
}
