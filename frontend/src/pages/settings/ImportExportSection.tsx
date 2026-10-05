// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { traefikApi } from '../../services/api';
import { DocumentTextIcon } from '@heroicons/react/24/outline';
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
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center">
          <DocumentTextIcon className="h-5 w-5 mr-2" />{t('settings:importExport.importTitle')}
        </h2>
        <ImportPanel traefikInstances={traefikInstances} />
      </div>

      <div className="pt-6 border-t border-border">
        <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center">
          <DocumentTextIcon className="h-5 w-5 mr-2" />{t('settings:importExport.exportTitle')}
        </h2>
        <ExportPanel traefikInstances={traefikInstances} />
      </div>
    </div>
  );
}
