import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { CloudIcon } from '@heroicons/react/24/outline';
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

  const { data: credentials, isLoading } = useQuery<OvhCredentialWithCount[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  return (
    <DataView
      title={t('ovh:title')}
      subtitle={t('ovh:subtitle')}
      icon={CloudIcon}
      addButton={{ label: t('ovh:addCredential'), to: '/ovh/new' }}
      data={credentials ?? []}
      isLoading={isLoading}
      keyExtractor={(c) => c.id}
      renderListItem={(c) => <OvhListItem credential={c} />}
      renderGridItem={(c) => <OvhGridItem credential={c} />}
      emptyIcon={CloudIcon}
      emptyText={t('ovh:noCredentials')}
      viewKey="ovh"
    />
  );
}
