// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { systemApi } from '../../services/api';

interface SystemStats {
  traefik?: { total: number; running: number };
  domains?: { total: number; syncFailed: number };
  routes?: number;
  dnsRecords?: number;
}

export default function GeneralTab() {
  const { t } = useTranslation(['settings', 'common']);

  const { data: stats } = useQuery<SystemStats>({
    queryKey: ['database-info'],
    queryFn: () => systemApi.getStats().then((res) => res.data),
  });

  return (
    <div className="space-y-8">
      {/* Application */}
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:general.application')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.version')}</p>
            <p className="text-content-primary font-medium">2.0.0</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.architecture')}</p>
            <p className="text-content-primary font-medium">Multi-Traefik</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.database')}</p>
            <p className="text-content-primary font-medium">PostgreSQL</p>
          </div>
        </div>
      </div>

      {/* System Status */}
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:general.systemStatus')}</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.traefikInstances')}</p>
            <p className="text-xl font-bold text-content-primary">{stats?.traefik?.total || 0}</p>
            <p className="text-green-400 text-xs">{stats?.traefik?.running || 0} {t('settings:general.running')}</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.domains')}</p>
            <p className="text-xl font-bold text-content-primary">{stats?.domains?.total || 0}</p>
            {stats?.domains?.syncFailed
              ? <p className="text-red-400 text-xs">{stats.domains.syncFailed} {t('settings:general.syncFailed', 'sync échouée')}</p>
              : <p className="text-green-400 text-xs">{t('settings:general.allSynced', 'sync OK')}</p>}
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.routes')}</p>
            <p className="text-xl font-bold text-content-primary">{stats?.routes || 0}</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:general.dnsRecords')}</p>
            <p className="text-xl font-bold text-content-primary">{stats?.dnsRecords || 0}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
