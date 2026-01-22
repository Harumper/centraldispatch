import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { systemApi, importApi, traefikApi, settingsApi, ovhApi, containerUpdatesApi } from '../services/api';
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
  GlobeAltIcon,
  ServerIcon,
  ArrowPathIcon,
  ClockIcon,
  PlayIcon,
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

  // DNS Challenge state
  const [challengeType, setChallengeType] = useState('HTTP');
  const [dnsProvider, setDnsProvider] = useState('');
  const [dnsDelayBeforeCheck, setDnsDelayBeforeCheck] = useState(30);
  const [dnsResolvers, setDnsResolvers] = useState('8.8.8.8:53, 1.1.1.1:53');
  const [ovhCredentialId, setOvhCredentialId] = useState('');
  const [dnsSettingsEditing, setDnsSettingsEditing] = useState(false);

  // Get Traefik instances for dropdown
  const { data: traefikInstances } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  // Get OVH credentials for DNS challenge
  const { data: ovhCredentials } = useQuery({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  // Get application settings (ACME config)
  const { data: appSettings, isLoading: settingsLoading } = useQuery({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((res) => res.data),
  });

  // Sync form state with loaded settings
  useEffect(() => {
    if (appSettings) {
      if (appSettings.acmeEmail && !acmeEmailEditing) {
        setAcmeEmail(appSettings.acmeEmail);
      }
      if (!dnsSettingsEditing) {
        if (appSettings.acmeChallengeType) setChallengeType(appSettings.acmeChallengeType);
        if (appSettings.dnsProvider) setDnsProvider(appSettings.dnsProvider);
        if (appSettings.dnsDelayBeforeCheck) setDnsDelayBeforeCheck(appSettings.dnsDelayBeforeCheck);
        if (appSettings.dnsResolvers) setDnsResolvers(appSettings.dnsResolvers.join(', '));
        if (appSettings.ovhCredentialId) setOvhCredentialId(appSettings.ovhCredentialId);
      }
    }
  }, [appSettings]);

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

  // Update DNS challenge settings mutation
  const updateDnsSettingsMutation = useMutation({
    mutationFn: (data) => settingsApi.updateSettings(data),
    onSuccess: () => {
      toast.success('ACME challenge settings updated');
      setDnsSettingsEditing(false);
      queryClient.invalidateQueries(['app-settings']);
      queryClient.invalidateQueries(['acme-status']);
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || 'Failed to update settings');
    },
  });

  const handleSaveDnsSettings = () => {
    const resolversArray = dnsResolvers.split(',').map(r => r.trim()).filter(Boolean);
    updateDnsSettingsMutation.mutate({
      acmeChallengeType: challengeType,
      dnsProvider: challengeType === 'DNS' ? dnsProvider : null,
      dnsDelayBeforeCheck: parseInt(dnsDelayBeforeCheck) || 30,
      dnsResolvers: resolversArray,
      ovhCredentialId: (challengeType === 'DNS' && dnsProvider === 'OVH') ? ovhCredentialId : null,
    });
  };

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
              <span className="text-white">{user?.name || 'N/A'}</span>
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
        {/* ACME / Let's Encrypt Configuration */}
        <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
          <h2 className="text-lg font-semibold text-white mb-4 flex items-center">
            <ShieldCheckIcon className="h-5 w-5 mr-2 text-green-400" />
            ACME / Let's Encrypt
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

          {/* Challenge Type Selection */}
          <div className="pt-4 border-t border-gray-700">
            <label className="block text-sm text-gray-400 mb-2 flex items-center">
              <ServerIcon className="h-4 w-4 mr-1" />
              Challenge Type
            </label>
            <p className="text-xs text-gray-500 mb-3">
              HTTP challenge requires port 80 open. DNS challenge works behind firewalls but requires DNS provider API.
            </p>
            <div className="flex gap-4 mb-4">
              <label className={`flex-1 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                challengeType === 'HTTP'
                  ? 'border-primary-500 bg-primary-500/10'
                  : 'border-gray-600 hover:border-gray-500'
              }`}>
                <input
                  type="radio"
                  name="challengeType"
                  value="HTTP"
                  checked={challengeType === 'HTTP'}
                  onChange={(e) => {
                    setChallengeType(e.target.value);
                    setDnsSettingsEditing(true);
                  }}
                  className="sr-only"
                />
                <div className="flex items-center mb-2">
                  <GlobeAltIcon className="h-5 w-5 text-blue-400 mr-2" />
                  <span className="text-white font-medium">HTTP-01</span>
                </div>
                <p className="text-xs text-gray-400">
                  Standard challenge via port 80. Simple but requires public access.
                </p>
              </label>
              <label className={`flex-1 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                challengeType === 'DNS'
                  ? 'border-primary-500 bg-primary-500/10'
                  : 'border-gray-600 hover:border-gray-500'
              }`}>
                <input
                  type="radio"
                  name="challengeType"
                  value="DNS"
                  checked={challengeType === 'DNS'}
                  onChange={(e) => {
                    setChallengeType(e.target.value);
                    setDnsSettingsEditing(true);
                  }}
                  className="sr-only"
                />
                <div className="flex items-center mb-2">
                  <ServerIcon className="h-5 w-5 text-green-400 mr-2" />
                  <span className="text-white font-medium">DNS-01</span>
                </div>
                <p className="text-xs text-gray-400">
                  Challenge via DNS TXT records. Works behind firewalls, supports wildcards.
                </p>
              </label>
            </div>

            {/* DNS Provider Settings (shown when DNS is selected) */}
            {challengeType === 'DNS' && (
              <div className="bg-gray-700/50 rounded-lg p-4 space-y-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-2">DNS Provider</label>
                  <select
                    value={dnsProvider}
                    onChange={(e) => {
                      setDnsProvider(e.target.value);
                      setDnsSettingsEditing(true);
                    }}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">Select a provider...</option>
                    <option value="OVH">OVH</option>
                    <option value="CLOUDFLARE">Cloudflare</option>
                    <option value="ROUTE53">AWS Route 53</option>
                    <option value="DIGITALOCEAN">DigitalOcean</option>
                    <option value="GANDI">Gandi</option>
                  </select>
                </div>

                {/* OVH Credential selector (when OVH is selected) */}
                {dnsProvider === 'OVH' && (
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">OVH Credential</label>
                    <select
                      value={ovhCredentialId}
                      onChange={(e) => {
                        setOvhCredentialId(e.target.value);
                        setDnsSettingsEditing(true);
                      }}
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="">Select OVH credential...</option>
                      {ovhCredentials?.map((cred) => (
                        <option key={cred.id} value={cred.id}>
                          {cred.name} ({cred.endpoint})
                        </option>
                      ))}
                    </select>
                    {(!ovhCredentials || ovhCredentials.length === 0) && (
                      <p className="text-xs text-yellow-400 mt-1">
                        No OVH credentials configured. Add one in the OVH Credentials page.
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">Delay Before Check (seconds)</label>
                    <input
                      type="number"
                      value={dnsDelayBeforeCheck}
                      onChange={(e) => {
                        setDnsDelayBeforeCheck(e.target.value);
                        setDnsSettingsEditing(true);
                      }}
                      min="0"
                      max="300"
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">DNS Resolvers</label>
                    <input
                      type="text"
                      value={dnsResolvers}
                      onChange={(e) => {
                        setDnsResolvers(e.target.value);
                        setDnsSettingsEditing(true);
                      }}
                      placeholder="8.8.8.8:53, 1.1.1.1:53"
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Save Button */}
            <div className="mt-4 flex justify-end">
              <button
                onClick={handleSaveDnsSettings}
                disabled={!dnsSettingsEditing || updateDnsSettingsMutation.isPending || (challengeType === 'DNS' && !dnsProvider)}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors"
              >
                {updateDnsSettingsMutation.isPending ? 'Saving...' : 'Save Challenge Settings'}
              </button>
            </div>
          </div>

          {/* Current ACME Server */}
          <div className="pt-3 border-t border-gray-700">
            <div className="flex items-center justify-between py-2">
              <span className="text-gray-400 text-sm">ACME Server</span>
              <span className="text-white text-xs font-mono truncate ml-2">
                {appSettings?.acmeServer || 'letsencrypt.org'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-gray-400 text-sm">Cert Resolver</span>
              <span className="text-white text-sm">
                {appSettings?.defaultCertResolver || 'letsencrypt'}
              </span>
            </div>
          </div>
        </div>
        </div>

        {/* Container Auto-Updates - Same row as ACME */}
        <ContainerUpdatesSection />
      </div>

      {/* Import / Export - Full width */}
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

    </div>
  );
}

// Container Updates Section Component
function ContainerUpdatesSection() {
  const queryClient = useQueryClient();

  // Fetch config
  const { data: config, isLoading } = useQuery({
    queryKey: ['container-update-config'],
    queryFn: () => containerUpdatesApi.getConfig().then((r) => r.data),
  });

  // Fetch status
  const { data: status } = useQuery({
    queryKey: ['container-update-status'],
    queryFn: () => containerUpdatesApi.getStatus().then((r) => r.data),
  });

  // Fetch schedule presets
  const { data: schedules } = useQuery({
    queryKey: ['container-update-schedules'],
    queryFn: () => containerUpdatesApi.getSchedules().then((r) => r.data),
  });

  // Update config mutation
  const updateConfigMutation = useMutation({
    mutationFn: (data) => containerUpdatesApi.updateConfig(data),
    onSuccess: () => {
      toast.success('Configuration updated');
      queryClient.invalidateQueries(['container-update-config']);
      queryClient.invalidateQueries(['container-update-status']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to update'),
  });

  // Check now mutation
  const checkNowMutation = useMutation({
    mutationFn: () => containerUpdatesApi.checkAll(),
    onSuccess: (res) => {
      const { checked, updates } = res.data;
      if (updates.length > 0) {
        toast.success(`Found ${updates.length} update(s) available`);
      } else {
        toast.success(`Checked ${checked} instance(s), all up to date`);
      }
      queryClient.invalidateQueries(['container-update-status']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Check failed'),
  });

  const formatDate = (date) => {
    if (!date) return 'Never';
    return new Date(date).toLocaleString();
  };

  if (isLoading) {
    return (
      <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
        <div className="animate-pulse h-40 bg-gray-700 rounded"></div>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
      <h2 className="text-lg font-semibold text-white mb-4 flex items-center">
        <ArrowPathIcon className="h-5 w-5 mr-2 text-blue-400" />
        Container Auto-Updates
      </h2>

      {/* Status summary */}
      {status && (
        <div className={`mb-4 p-3 rounded-lg flex items-center justify-between ${
          config?.enabled
            ? 'bg-green-500/10 border border-green-500/30'
            : 'bg-gray-700/50 border border-gray-600'
        }`}>
          <div className="flex items-center">
            {config?.enabled ? (
              <>
                <CheckCircleIcon className="h-5 w-5 text-green-400 mr-2" />
                <span className="text-green-400">Auto-update checking enabled</span>
              </>
            ) : (
              <>
                <ExclamationTriangleIcon className="h-5 w-5 text-gray-400 mr-2" />
                <span className="text-gray-400">Auto-update checking disabled</span>
              </>
            )}
          </div>
          {status.pendingUpdates > 0 && (
            <span className="px-2 py-1 bg-yellow-500/20 text-yellow-400 text-sm rounded">
              {status.pendingUpdates} update(s) available
            </span>
          )}
        </div>
      )}

      <div className="space-y-4">
        {/* Enable toggle */}
        <div className="flex items-center justify-between py-2">
          <div>
            <p className="text-white">Enable Automatic Checking</p>
            <p className="text-gray-400 text-sm">Periodically check for new container images</p>
          </div>
          <button
            onClick={() => updateConfigMutation.mutate({ enabled: !config?.enabled })}
            disabled={updateConfigMutation.isPending}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              config?.enabled ? 'bg-green-600' : 'bg-gray-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                config?.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Schedule */}
        <div>
          <label className="block text-sm text-gray-400 mb-2 flex items-center">
            <ClockIcon className="h-4 w-4 mr-1" />
            Check Schedule
          </label>
          <select
            value={config?.checkSchedule || '0 */6 * * *'}
            onChange={(e) => updateConfigMutation.mutate({ checkSchedule: e.target.value })}
            disabled={updateConfigMutation.isPending}
            className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500"
          >
            {schedules?.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {/* Auto-update toggle */}
        <div className="flex items-center justify-between py-2 border-t border-gray-700 pt-4">
          <div>
            <p className="text-white">Auto-Apply Updates</p>
            <p className="text-gray-400 text-sm">Automatically update containers when new images are found</p>
          </div>
          <button
            onClick={() => updateConfigMutation.mutate({ autoUpdate: !config?.autoUpdate })}
            disabled={updateConfigMutation.isPending}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              config?.autoUpdate ? 'bg-primary-600' : 'bg-gray-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                config?.autoUpdate ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Maintenance window (only shown when autoUpdate is enabled) */}
        {config?.autoUpdate && (
          <div className="bg-gray-700/50 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-white text-sm">Maintenance Window</p>
                <p className="text-gray-400 text-xs">Only apply updates during this time window</p>
              </div>
              <button
                onClick={() => updateConfigMutation.mutate({
                  maintenanceWindowEnabled: !config?.maintenanceWindowEnabled
                })}
                disabled={updateConfigMutation.isPending}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  config?.maintenanceWindowEnabled ? 'bg-primary-600' : 'bg-gray-600'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                    config?.maintenanceWindowEnabled ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {config?.maintenanceWindowEnabled && (
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="block text-xs text-gray-400 mb-1">Start Hour</label>
                  <select
                    value={config?.maintenanceWindowStart ?? 2}
                    onChange={(e) => updateConfigMutation.mutate({
                      maintenanceWindowStart: parseInt(e.target.value)
                    })}
                    className="w-full bg-gray-700 border border-gray-600 rounded px-2 py-1 text-sm text-white"
                  >
                    {[...Array(24)].map((_, i) => (
                      <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>
                    ))}
                  </select>
                </div>
                <span className="text-gray-400 mt-4">to</span>
                <div className="flex-1">
                  <label className="block text-xs text-gray-400 mb-1">End Hour</label>
                  <select
                    value={config?.maintenanceWindowEnd ?? 5}
                    onChange={(e) => updateConfigMutation.mutate({
                      maintenanceWindowEnd: parseInt(e.target.value)
                    })}
                    className="w-full bg-gray-700 border border-gray-600 rounded px-2 py-1 text-sm text-white"
                  >
                    {[...Array(24)].map((_, i) => (
                      <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Notifications */}
        <div className="border-t border-gray-700 pt-4">
          <p className="text-sm text-gray-400 mb-2">Notification Preferences</p>
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config?.notifyOnAvailable ?? true}
                onChange={(e) => updateConfigMutation.mutate({ notifyOnAvailable: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500"
              />
              <span className="text-sm text-gray-300">Notify when updates are available</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config?.notifyOnUpdate ?? true}
                onChange={(e) => updateConfigMutation.mutate({ notifyOnUpdate: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500"
              />
              <span className="text-sm text-gray-300">Notify when containers are updated</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config?.notifyOnFailure ?? true}
                onChange={(e) => updateConfigMutation.mutate({ notifyOnFailure: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500"
              />
              <span className="text-sm text-gray-300">Notify on update failures</span>
            </label>
          </div>
        </div>

        {/* Status info */}
        <div className="border-t border-gray-700 pt-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-gray-400">Last Check</span>
            <p className="text-white">{formatDate(status?.config?.lastCheckAt)}</p>
          </div>
          <div>
            <span className="text-gray-400">Last Update</span>
            <p className="text-white">{formatDate(status?.config?.lastUpdateAt)}</p>
          </div>
        </div>

        {/* Check now button */}
        <div className="pt-4">
          <button
            onClick={() => checkNowMutation.mutate()}
            disabled={checkNowMutation.isPending}
            className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors"
          >
            {checkNowMutation.isPending ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-white mr-2"></div>
                Checking...
              </>
            ) : (
              <>
                <PlayIcon className="h-4 w-4 mr-2" />
                Check for Updates Now
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
