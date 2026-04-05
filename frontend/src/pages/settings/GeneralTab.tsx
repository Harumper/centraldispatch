import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { systemApi } from '../../services/api';

interface Preferences {
  theme: 'dark' | 'light';
}

interface SystemStats {
  traefik?: { total: number; running: number };
  domains?: { total: number; active: number };
  routes?: number;
  dnsRecords?: number;
}

export default function GeneralTab() {
  const queryClient = useQueryClient();
  const { i18n } = useTranslation();

  const { data: preferences } = useQuery<Preferences>({
    queryKey: ['preferences'],
    queryFn: () => systemApi.getPreferences().then((res) => res.data),
  });

  const { data: stats } = useQuery<SystemStats>({
    queryKey: ['database-info'],
    queryFn: () => systemApi.getStats().then((res) => res.data),
  });

  const updatePreferences = useMutation({
    mutationFn: (data: Record<string, unknown>) => systemApi.updatePreferences(data),
    onSuccess: () => {
      toast.success('Preferences saved');
      queryClient.invalidateQueries({ queryKey: ['preferences'] });
    },
  });

  const toggleTheme = () => {
    const newTheme = preferences?.theme === 'dark' ? 'light' : 'dark';
    updatePreferences.mutate({ theme: newTheme }, {
      onSuccess: () => {
        document.documentElement.classList.toggle('dark', newTheme === 'dark');
      },
    });
  };

  return (
    <div className="space-y-8">
      {/* Application */}
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">Application</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Version</p>
            <p className="text-white font-medium">2.0.0</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Architecture</p>
            <p className="text-white font-medium">Multi-Traefik</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Database</p>
            <p className="text-white font-medium">PostgreSQL</p>
          </div>
        </div>
      </div>

      {/* System Status */}
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">System Status</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Traefik Instances</p>
            <p className="text-xl font-bold text-white">{stats?.traefik?.total || 0}</p>
            <p className="text-green-400 text-xs">{stats?.traefik?.running || 0} running</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Domains</p>
            <p className="text-xl font-bold text-white">{stats?.domains?.total || 0}</p>
            <p className="text-green-400 text-xs">{stats?.domains?.active || 0} active</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Routes</p>
            <p className="text-xl font-bold text-white">{stats?.routes || 0}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">DNS Records</p>
            <p className="text-xl font-bold text-white">{stats?.dnsRecords || 0}</p>
          </div>
        </div>
      </div>

      {/* Language */}
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">Language</h3>
        <div className="flex items-center justify-between p-4 bg-gray-900/50 rounded-lg">
          <div>
            <p className="text-white font-medium">Interface Language</p>
            <p className="text-gray-400 text-xs mt-0.5">Choose the display language for the interface</p>
          </div>
          <select
            value={i18n.language?.split('-')[0] || 'en'}
            onChange={(e) => i18n.changeLanguage(e.target.value)}
            className="px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50"
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>
      </div>

      {/* Theme */}
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">Theme</h3>
        <div className="flex items-center justify-between p-4 bg-gray-900/50 rounded-lg">
          <div>
            <p className="text-white font-medium">Dark Mode</p>
            <p className="text-gray-400 text-xs mt-0.5">Toggle between dark and light themes</p>
          </div>
          <button
            onClick={toggleTheme}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              preferences?.theme === 'dark' ? 'bg-primary-600' : 'bg-gray-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                preferences?.theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
