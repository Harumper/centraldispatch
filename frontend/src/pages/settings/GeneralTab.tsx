// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › System › Overview — the application (version, architecture, database: the values it has always shown)
 * and the state of what it manages (GET /system/stats), on the settings socle: two SettingsSections, counter tiles in
 * tokens, a placeholder while loading (never a silent 0).
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { systemApi } from '../../services/api';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import StatTiles from '../../components/settings/StatTiles';

interface SystemStats {
  traefik?: { total: number; running: number };
  domains?: { total: number; syncFailed: number };
  routes?: number;
  dnsRecords?: number;
}

export default function GeneralTab() {
  const { t } = useTranslation(['settings', 'common']);
  const { data: stats, isLoading, isError } = useQuery<SystemStats>({
    queryKey: ['database-info'],
    queryFn: () => systemApi.getStats().then((res) => res.data),
  });
  const n = (v: number | undefined) => (isError || v === undefined ? '—' : v);
  const failed = stats?.domains?.syncFailed ?? 0;

  return (
    <SettingsStack>
      <SettingsSection title={t('settings:general.application')} testId="overview-application">
        {/* The version stays as it was shown (no API exposes it yet) */}
        <StatTiles items={[
          { key: 'version', label: t('settings:general.version'), value: <span className="text-base">2.0.0</span> },
          { key: 'architecture', label: t('settings:general.architecture'), value: <span className="text-base">Multi-Traefik</span> },
          { key: 'database', label: t('settings:general.database'), value: <span className="text-base">PostgreSQL</span> },
        ]} />
      </SettingsSection>
      <SettingsSection title={t('settings:general.systemStatus')} testId="overview-status">
        <StatTiles loading={isLoading} items={[
          { key: 'instances', label: t('settings:general.traefikInstances'), value: n(stats?.traefik?.total),
            detail: stats?.traefik && <span className="text-success">{stats.traefik.running} {t('settings:general.running')}</span> },
          { key: 'domains', label: t('settings:general.domains'), value: n(stats?.domains?.total),
            detail: stats?.domains && (failed > 0
              ? <span className="text-danger">{failed} {t('settings:general.syncFailed')}</span>
              : <span className="text-success">{t('settings:general.allSynced')}</span>) },
          { key: 'routes', label: t('settings:general.routes'), value: n(stats?.routes) },
          { key: 'records', label: t('settings:general.dnsRecords'), value: n(stats?.dnsRecords) },
        ]} />
      </SettingsSection>
    </SettingsStack>
  );
}
