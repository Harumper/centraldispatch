import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { systemApi, importApi, traefikApi, settingsApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import {
  ArrowUpTrayIcon,
  ArrowDownTrayIcon,
  DocumentTextIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
  ShieldCheckIcon,
  EnvelopeIcon,
} from '@heroicons/react/24/outline';

export default function Settings() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  // Import/Export state
  const [yamlConfig, setYamlConfig] = useState('');
  const [selectedTraefik, setSelectedTraefik] = useState('');
  const [previewResult, setPreviewResult] = useState(null);
  const [showPreview, setShowPreview] = useState(false);

  // ACME state
  const [acmeEmail, setAcmeEmail] = useState('');
  const [acmeEmailEditing, setAcmeEmailEditing] = useState(false);

  // Get Traefik instances for dropdown
  const { data: traefikInstances } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  // Get application settings (ACME config)
  const { data: appSettings, isLoading: settingsLoading } = useQuery({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((res) => res.data),
    onSuccess: (data) => {
      if (data?.acmeEmail && !acmeEmailEditing) {
        setAcmeEmail(data.acmeEmail);
      }
    },
  });

  // Get ACME status
  const { data: acmeStatus } = useQuery({
    queryKey: ['acme-status'],
    queryFn: () => settingsApi.getAcmeStatus().then((res) => res.data),
  });

  // Update ACME email mutation
  const updateAcmeEmailMutation = useMutation({
    mutationFn: (email) => settingsApi.updateAcmeEmail(email),
    onSuccess: () => {
      toast.success('ACME email updated successfully');
      setAcmeEmailEditing(false);
      queryClient.invalidateQueries(['app-settings']);
      queryClient.invalidateQueries(['acme-status']);
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || 'Failed to update ACME email');
    },
  });

  const { data: preferences } = useQuery({
    queryKey: ['preferences'],
    queryFn: () => systemApi.getPreferences().then((res) => res.data),
  });

  const { data: dbInfo } = useQuery({
    queryKey: ['database-info'],
    queryFn: () => systemApi.getStats().then((res) => res.data),
  });

  const updatePreferences = useMutation({
    mutationFn: (data) => systemApi.updatePreferences(data),
    onSuccess: () => {
      toast.success('Preferences saved');
      queryClient.invalidateQueries(['preferences']);
    },
  });

  // Import preview mutation
  const previewMutation = useMutation({
    mutationFn: () => importApi.preview(yamlConfig, selectedTraefik || null),
    onSuccess: (res) => {
      setPreviewResult(res.data);
      setShowPreview(true);
      toast.success('Preview generated');
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || 'Preview failed');
    },
  });

  // Import mutation
  const importMutation = useMutation({
    mutationFn: () => importApi.import(yamlConfig, selectedTraefik || null),
    onSuccess: (res) => {
      toast.success(`Import successful: ${res.data.summary.routesCreated} routes created`);
      setPreviewResult(null);
      setShowPreview(false);
      setYamlConfig('');
      queryClient.invalidateQueries(['domains']);
      queryClient.invalidateQueries(['routes']);
      queryClient.invalidateQueries(['services']);
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || 'Import failed');
    },
  });

  // Export function
  const handleExport = async () => {
    try {
      const res = await importApi.export(selectedTraefik || null);
      const blob = new Blob([res.data], { type: 'text/yaml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `traefik-config-${new Date().toISOString().split('T')[0]}.yaml`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Configuration exported');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  const toggleTheme = () => {
    const newTheme = preferences?.theme === 'dark' ? 'light' : 'dark';
    updatePreferences.mutate({ theme: newTheme });
    document.documentElement.classList.toggle('dark', newTheme === 'dark');
  };

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-gray-400 mt-1">Application configuration</p>
      </div>

      {/* User Info */}
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4">User Information</h2>
        <div className="space-y-3">
          <div className="flex items-center justify-between py-2 border-b border-gray-700">
            <span className="text-gray-400">Name</span>
            <span className="text-white">{user?.name || 'N/A'}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-gray-700">
            <span className="text-gray-400">Email</span>
            <span className="text-white">{user?.email || 'N/A'}</span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-gray-400">User ID</span>
            <span className="text-white font-mono text-sm">{user?.id || 'N/A'}</span>
          </div>
        </div>
      </div>

      {/* ACME / Let's Encrypt Configuration */}
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center">
          <ShieldCheckIcon className="h-5 w-5 mr-2 text-green-400" />
          ACME / Let's Encrypt Configuration
        </h2>

        {/* Status indicator */}
        <div className={`mb-4 p-3 rounded-lg flex items-center ${
          acmeStatus?.configured
            ? 'bg-green-500/10 border border-green-500/30'
            : 'bg-yellow-500/10 border border-yellow-500/30'
        }`}>
          {acmeStatus?.configured ? (
            <>
              <CheckCircleIcon className="h-5 w-5 text-green-400 mr-2" />
              <span className="text-green-400">ACME is configured and ready for Let's Encrypt certificates</span>
            </>
          ) : (
            <>
              <ExclamationTriangleIcon className="h-5 w-5 text-yellow-400 mr-2" />
              <span className="text-yellow-400">
                Please configure an email address to use Let's Encrypt certificates
              </span>
            </>
          )}
        </div>

        {/* ACME Email */}
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-2 flex items-center">
              <EnvelopeIcon className="h-4 w-4 mr-1" />
              ACME Email Address
            </label>
            <p className="text-xs text-gray-500 mb-2">
              This email will be used for Let's Encrypt certificate registration and expiration notifications.
            </p>
            <div className="flex gap-3">
              <input
                type="email"
                value={acmeEmail}
                onChange={(e) => {
                  setAcmeEmail(e.target.value);
                  setAcmeEmailEditing(true);
                }}
                placeholder="admin@yourdomain.com"
                className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
              <button
                onClick={() => updateAcmeEmailMutation.mutate(acmeEmail)}
                disabled={!acmeEmail || updateAcmeEmailMutation.isPending || acmeEmail === appSettings?.acmeEmail}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors"
              >
                {updateAcmeEmailMutation.isPending ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          {/* Current ACME Server */}
          <div className="pt-3 border-t border-gray-700">
            <div className="flex items-center justify-between py-2">
              <span className="text-gray-400 text-sm">ACME Server</span>
              <span className="text-white text-sm font-mono">
                {appSettings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-gray-400 text-sm">Default Cert Resolver</span>
              <span className="text-white text-sm">
                {appSettings?.defaultCertResolver || 'letsencrypt'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Appearance */}
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4">Appearance</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-white">Dark Mode</p>
            <p className="text-gray-400 text-sm">Toggle dark/light theme</p>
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

      {/* Import / Export */}
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center">
          <DocumentTextIcon className="h-5 w-5 mr-2" />
          Import / Export YAML
        </h2>

        {/* Traefik Instance Selector */}
        <div className="mb-4">
          <label className="block text-sm text-gray-400 mb-2">
            Instance Traefik (optionnel)
          </label>
          <select
            value={selectedTraefik}
            onChange={(e) => setSelectedTraefik(e.target.value)}
            className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500"
          >
            <option value="">Toutes les instances</option>
            {traefikInstances?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.role})
              </option>
            ))}
          </select>
        </div>

        {/* YAML Textarea */}
        <div className="mb-4">
          <label className="block text-sm text-gray-400 mb-2">
            Configuration YAML
          </label>
          <textarea
            value={yamlConfig}
            onChange={(e) => setYamlConfig(e.target.value)}
            placeholder={`# Exemple de configuration:
my-app:
  domain: app.example.com
  target: http://10.0.0.10:3000

my-api:
  domain: api.example.com
  target: https://10.0.0.10:8443
  option: insecureTransport`}
            rows={10}
            className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-3 text-white font-mono text-sm focus:ring-2 focus:ring-primary-500 placeholder-gray-500"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3 mb-4">
          <button
            onClick={() => previewMutation.mutate()}
            disabled={!yamlConfig.trim() || previewMutation.isPending}
            className="flex items-center px-4 py-2 bg-gray-600 hover:bg-gray-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors"
          >
            <DocumentTextIcon className="h-4 w-4 mr-2" />
            {previewMutation.isPending ? 'Analyse...' : 'Prévisualiser'}
          </button>
          <button
            onClick={() => importMutation.mutate()}
            disabled={!yamlConfig.trim() || importMutation.isPending}
            className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors"
          >
            <ArrowUpTrayIcon className="h-4 w-4 mr-2" />
            {importMutation.isPending ? 'Import...' : 'Importer'}
          </button>
          <button
            onClick={handleExport}
            className="flex items-center px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg transition-colors ml-auto"
          >
            <ArrowDownTrayIcon className="h-4 w-4 mr-2" />
            Exporter
          </button>
        </div>

        {/* Preview Results */}
        {showPreview && previewResult && (
          <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
            <h3 className="text-white font-medium mb-3">Prévisualisation</h3>

            {/* Summary */}
            <div className="grid grid-cols-4 gap-3 mb-4">
              <div className="bg-gray-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-blue-400">
                  {previewResult.summary?.domainsCreated || 0}
                </div>
                <div className="text-xs text-gray-400">Domaines à créer</div>
              </div>
              <div className="bg-gray-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-green-400">
                  {previewResult.summary?.servicesCreated || 0}
                </div>
                <div className="text-xs text-gray-400">Services à créer</div>
              </div>
              <div className="bg-gray-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-purple-400">
                  {previewResult.summary?.routesCreated || previewResult.details?.routes?.length || 0}
                </div>
                <div className="text-xs text-gray-400">Routes à créer</div>
              </div>
              <div className="bg-gray-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-yellow-400">
                  {previewResult.summary?.skipped || 0}
                </div>
                <div className="text-xs text-gray-400">Ignorées</div>
              </div>
            </div>

            {/* Domains */}
            {previewResult.details?.domains?.length > 0 && (
              <div className="mb-3">
                <h4 className="text-sm text-gray-400 mb-2">Domaines</h4>
                <div className="space-y-1">
                  {previewResult.details.domains.map((d, i) => (
                    <div key={i} className="flex items-center text-sm">
                      {d.wouldCreate || d.created ? (
                        <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" />
                      ) : (
                        <ExclamationTriangleIcon className="h-4 w-4 text-yellow-400 mr-2" />
                      )}
                      <span className="text-white">{d.name}</span>
                      {d.isLocal && (
                        <span className="ml-2 px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs rounded">
                          LOCAL
                        </span>
                      )}
                      {d.existing && (
                        <span className="ml-2 text-gray-500 text-xs">existant</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Routes */}
            {previewResult.details?.routes?.length > 0 && (
              <div className="mb-3">
                <h4 className="text-sm text-gray-400 mb-2">Routes</h4>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {previewResult.details.routes.map((r, i) => (
                    <div key={i} className="flex items-center text-sm">
                      <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" />
                      <span className="text-white">{r.domain}</span>
                      <span className="text-gray-500 mx-2">→</span>
                      <span className="text-gray-400 font-mono text-xs">{r.target}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Errors */}
            {previewResult.details?.errors?.length > 0 && (
              <div>
                <h4 className="text-sm text-red-400 mb-2">Erreurs</h4>
                <div className="space-y-1">
                  {previewResult.details.errors.map((e, i) => (
                    <div key={i} className="flex items-center text-sm">
                      <XCircleIcon className="h-4 w-4 text-red-400 mr-2" />
                      <span className="text-red-300">{e.name}: {e.error}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => setShowPreview(false)}
              className="mt-3 text-sm text-gray-400 hover:text-white"
            >
              Fermer la prévisualisation
            </button>
          </div>
        )}
      </div>

      {/* System Info */}
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4">System Information</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-gray-700/50 rounded-lg p-4">
            <p className="text-gray-400 text-sm">Traefik Instances</p>
            <p className="text-2xl font-bold text-white">{dbInfo?.traefik?.total || 0}</p>
            <p className="text-green-400 text-sm">{dbInfo?.traefik?.running || 0} running</p>
          </div>
          <div className="bg-gray-700/50 rounded-lg p-4">
            <p className="text-gray-400 text-sm">Domains</p>
            <p className="text-2xl font-bold text-white">{dbInfo?.domains?.total || 0}</p>
            <p className="text-green-400 text-sm">{dbInfo?.domains?.active || 0} active</p>
          </div>
          <div className="bg-gray-700/50 rounded-lg p-4">
            <p className="text-gray-400 text-sm">Routes</p>
            <p className="text-2xl font-bold text-white">{dbInfo?.routes || 0}</p>
          </div>
          <div className="bg-gray-700/50 rounded-lg p-4">
            <p className="text-gray-400 text-sm">DNS Records</p>
            <p className="text-2xl font-bold text-white">{dbInfo?.dnsRecords || 0}</p>
          </div>
        </div>
      </div>

      {/* About */}
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
        <h2 className="text-lg font-semibold text-white mb-4">About</h2>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-400">Application</span>
            <span className="text-white">Traefik Manager</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Version</span>
            <span className="text-white">2.0.0</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Architecture</span>
            <span className="text-white">Multi-Traefik with Drag & Drop</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Database</span>
            <span className="text-white">PostgreSQL</span>
          </div>
        </div>
      </div>
    </div>
  );
}
