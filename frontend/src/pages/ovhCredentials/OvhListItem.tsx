// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { dnsCredentialPath } from '../../lib/dnsCredentialsPaths';
import { useTranslation } from 'react-i18next';
import { CloudIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import type { OvhCredential } from '../../types/models';

interface OvhCredentialWithCount extends OvhCredential { _count?: { domains?: number } }

export default function OvhListItem({ credential: c }: { credential: OvhCredentialWithCount }) {
  const { t } = useTranslation(['ovh', 'common']);
  const navigate = useNavigate();

  return (
    <DataViewListItem
      onClick={() => navigate(dnsCredentialPath(c.id))}
      icon={CloudIcon}
      iconColor={c.isActive ? 'text-green-400' : 'text-red-400'}
      iconBg={c.isActive ? 'bg-success-bg' : 'bg-danger-bg'}
      statusDot={c.isActive ? 'green' : 'red'}
      borderColor={c.isActive ? 'border-success-border' : 'border-danger-border'}
      title={c.name}
      badges={[
        { label: c.provider === 'CLOUDFLARE' ? 'Cloudflare' : `OVH · ${c.endpoint ?? 'ovh-eu'}`, className: 'bg-surface-tertiary text-content-secondary' },
        c.isActive
          ? { label: t('common:status.active'), className: 'badge-success' }
          : { label: t('common:status.inactive'), className: 'badge-danger' },
      ]}
      meta={[
        `${c._count?.domains || 0} ${t('ovh:domainsLinked')}`,
        `${t('common:time.lastUsed')}: ${c.lastUsedAt ? formatDate(c.lastUsedAt) : t('common:never')}`,
      ]}
      detailTo={dnsCredentialPath(c.id)}
    />
  );
}
