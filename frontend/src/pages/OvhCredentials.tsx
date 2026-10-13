// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CloudIcon, ArrowLeftIcon } from '@heroicons/react/24/outline';
import { DNS_CREDENTIAL_NEW_PATH, DNS_CREDENTIALS_PARENT } from '../lib/dnsCredentialsPaths';
import { ovhApi } from '../services/api';
import type { OvhCredential } from '../types/models';
import { DataView } from '../components/DataView';
import OvhListItem from './ovhCredentials/OvhListItem';
import OvhGridItem from './ovhCredentials/OvhGridItem';

interface OvhCredentialWithCount extends OvhCredential {
  _count?: { domains?: number };
}

export default function OvhCredentials() {
  const { t } = useTranslation(['ovh', 'common']);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const { data: credentials, isLoading } = useQuery<OvhCredentialWithCount[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  const filtered = useMemo(() => {
    if (!credentials) return [];
    return credentials.filter((c) => {
      const hay = `${c.name} ${c.provider ?? ''} ${c.endpoint ?? ''}`.toLowerCase();
      if (search && !hay.includes(search.toLowerCase())) return false;
      if (statusFilter === 'active' && !c.isActive) return false;
      if (statusFilter === 'inactive' && c.isActive) return false;
      return true;
    });
  }, [credentials, search, statusFilter]);

  const sc = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <DataView
      title={t('ovh:title')}
      subtitle={t('ovh:subtitle')}
      icon={CloudIcon}
      addButton={{ label: t('ovh:addCredential'), to: DNS_CREDENTIAL_NEW_PATH }}
      headerExtra={/* Lot 5: a sub-page of Certificates → Emission */
        <Link to={DNS_CREDENTIALS_PARENT} data-testid="dns-credentials-parent" className="inline-flex items-center gap-1 text-sm text-primary-400 hover:text-primary-300">
          <ArrowLeftIcon className="h-4 w-4" />{t('ovh:parentLink')}
        </Link>}
      data={filtered}
      isLoading={isLoading}
      keyExtractor={(c) => c.id}
      renderListItem={(c) => <OvhListItem credential={c} />}
      renderGridItem={(c) => <OvhGridItem credential={c} />}
      searchPlaceholder={t('ovh:searchPlaceholder', 'Search credentials...')}
      searchValue={search}
      onSearch={setSearch}
      filterSlot={
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={sc}>
          <option value="">{t('common:filters.allStatuses')}</option>
          <option value="active">{t('common:status.active')}</option>
          <option value="inactive">{t('common:status.inactive')}</option>
        </select>
      }
      emptyIcon={CloudIcon}
      emptyText={t('ovh:noCredentials')}
      viewKey="ovh"
    />
  );
}
