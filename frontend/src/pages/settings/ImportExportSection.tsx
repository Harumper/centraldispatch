// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { traefikApi } from '../../services/api';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import type { TraefikInstance } from '../../types';
import type { AxiosResponse } from 'axios';
import ExportPanel from './ExportPanel';
import ImportPanel from './ImportPanel';

export default function ImportExportSection() {
  const { t } = useTranslation(['settings']);
  const { data: traefikInstances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });

  return (
    <SettingsStack>
      <SettingsSection title={t('settings:importExport.importTitle')} testId="import-section"><ImportPanel traefikInstances={traefikInstances} /></SettingsSection>
      <SettingsSection title={t('settings:importExport.exportTitle')} testId="export-section"><ExportPanel traefikInstances={traefikInstances} /></SettingsSection>
    </SettingsStack>
  );
}
