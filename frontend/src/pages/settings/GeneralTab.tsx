import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { systemApi } from '../../services/api';
import TraefikImageSection from './TraefikImageSection';
import PrometheusSdSection from './PrometheusSdSection';

interface SystemStats {
  traefik?: { total: number; running: number };
  domains?: { total: number; syncFailed: number };
  routes?: number;
  dnsRecords?: number;
}

export default function GeneralTab() {
  const { t, i18n } = useTranslation(['settings', 'common']);
  const [currentTheme, setCurrentTheme] = useState(() => localStorage.getItem('theme') || 'dark');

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

      {/* Language */}
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:general.language')}</h3>
        <div className="flex items-center justify-between p-4 bg-surface-tertiary rounded-lg">
          <div>
            <p className="text-content-primary font-medium">{t('settings:general.interfaceLanguage')}</p>
            <p className="text-content-secondary text-xs mt-0.5">{t('settings:general.chooseLanguage')}</p>
          </div>
          <select
            value={i18n.language?.split('-')[0] || 'en'}
            onChange={(e) => i18n.changeLanguage(e.target.value)}
            className="px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50"
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>
      </div>

      {/* Theme */}
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:general.theme')}</h3>
        <div className="flex items-center justify-between p-4 bg-surface-tertiary rounded-lg">
          <div>
            <p className="text-content-primary font-medium">{t('settings:general.theme')}</p>
            <p className="text-content-secondary text-xs mt-0.5">{t('settings:general.toggleTheme')}</p>
          </div>
          <select
            value={currentTheme}
            onChange={(e) => {
              const theme = e.target.value;
              setCurrentTheme(theme);
              localStorage.setItem('theme', theme);
              document.documentElement.className = `theme-${theme}`;
            }}
            className="px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50"
          >
            <option value="dark">Dark</option>
            <option value="dim">Dim</option>
            <option value="light">Light</option>
          </select>
        </div>
      </div>

      {/* Traefik image */}
      <TraefikImageSection />

      {/* Prometheus auto-discovery */}
      <PrometheusSdSection />
    </div>
  );
}
