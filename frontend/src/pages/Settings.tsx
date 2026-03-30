import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { systemApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import ContainerUpdatesSection from './settings/ContainerUpdatesSection';
import ImportExportSection from './settings/ImportExportSection';
import AcmeSection from './settings/AcmeSection';

interface Preferences {
  theme: 'dark' | 'light';
}

interface SystemStats {
  traefik?: { total: number; running: number };
  domains?: { total: number; active: number };
  routes?: number;
  dnsRecords?: number;
}

export default function Settings() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const { data: preferences } = useQuery<Preferences>({
    queryKey: ['preferences'],
    queryFn: () => systemApi.getPreferences().then((res) => res.data),
  });

  const { data: dbInfo } = useQuery<SystemStats>({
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
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-gray-400 mt-1">Application configuration</p>
      </div>

      {/* Top row - User Info + System Info + Appearance */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        {/* User Info */}
        <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
          <h2 className="text-lg font-semibold text-white mb-4">User Information</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between py-2 border-b border-gray-700">
              <span className="text-gray-400">Name</span>
              <span className="text-white">{user?.username || 'N/A'}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-gray-700">
              <span className="text-gray-400">Email</span>
              <span className="text-white truncate ml-2">{user?.email || 'N/A'}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-gray-400">User ID</span>
              <span className="text-white font-mono text-xs truncate ml-2">{user?.id || 'N/A'}</span>
            </div>
          </div>
        </div>

        {/* System Info */}
        <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
          <h2 className="text-lg font-semibold text-white mb-4">System Information</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-gray-700/50 rounded-lg p-3">
              <p className="text-gray-400 text-xs">Traefik</p>
              <p className="text-xl font-bold text-white">{dbInfo?.traefik?.total || 0}</p>
              <p className="text-green-400 text-xs">{dbInfo?.traefik?.running || 0} running</p>
            </div>
            <div className="bg-gray-700/50 rounded-lg p-3">
              <p className="text-gray-400 text-xs">Domains</p>
              <p className="text-xl font-bold text-white">{dbInfo?.domains?.total || 0}</p>
              <p className="text-green-400 text-xs">{dbInfo?.domains?.active || 0} active</p>
            </div>
            <div className="bg-gray-700/50 rounded-lg p-3">
              <p className="text-gray-400 text-xs">Routes</p>
              <p className="text-xl font-bold text-white">{dbInfo?.routes || 0}</p>
            </div>
            <div className="bg-gray-700/50 rounded-lg p-3">
              <p className="text-gray-400 text-xs">DNS Records</p>
              <p className="text-xl font-bold text-white">{dbInfo?.dnsRecords || 0}</p>
            </div>
          </div>
        </div>

        {/* Appearance + About */}
        <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
          <h2 className="text-lg font-semibold text-white mb-4">Application</h2>
          <div className="flex items-center justify-between py-2 border-b border-gray-700 mb-3">
            <div>
              <p className="text-white">Dark Mode</p>
              <p className="text-gray-400 text-xs">Toggle theme</p>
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
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-400">Version</span>
              <span className="text-white">2.0.0</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Architecture</span>
              <span className="text-white">Multi-Traefik</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Database</span>
              <span className="text-white">PostgreSQL</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main config sections - 2 column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <AcmeSection />
        <ContainerUpdatesSection />
      </div>

      {/* Import / Export - Full width */}
      <ImportExportSection />
    </div>
  );
}
