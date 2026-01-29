import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  KeyIcon,
  PlusIcon,
  TrashIcon,
  ClipboardIcon,
  CheckCircleIcon,
  XCircleIcon,
  EyeSlashIcon,
  ClockIcon,
  GlobeAltIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { apiKeysApi } from '../services/api';

export default function ApiKeys() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [newToken, setNewToken] = useState(null);

  // Fetch API keys
  const { data: apiKeys, isLoading } = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiKeysApi.list().then((r) => r.data),
  });

  // Toggle mutation
  const toggleMutation = useMutation({
    mutationFn: (id) => apiKeysApi.toggle(id),
    onSuccess: (response) => {
      toast.success(response.data.message);
      queryClient.invalidateQueries(['api-keys']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to toggle'),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id) => apiKeysApi.delete(id),
    onSuccess: (response) => {
      toast.success(response.data.message);
      queryClient.invalidateQueries(['api-keys']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete'),
  });

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };

  const formatDate = (date) => {
    if (!date) return 'Never';
    return new Date(date).toLocaleString();
  };

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">API Keys</h1>
          <p className="text-gray-400">
            Manage API keys for external integrations (GridIPAM, scripts, CI/CD)
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          Create API Key
        </button>
      </div>

      {/* New token banner */}
      {newToken && (
        <div className="mb-6 bg-yellow-500/10 border border-yellow-500/50 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <EyeSlashIcon className="w-6 h-6 text-yellow-400 mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-yellow-400">Save your API Key now!</p>
              <p className="text-sm text-yellow-400/80 mb-3">
                This token will only be shown once. Copy it to GridIPAM or your integration.
              </p>
              <div className="flex items-center gap-2 bg-gray-900 rounded-lg p-2">
                <code className="flex-1 text-sm font-mono text-green-400 break-all">
                  {newToken}
                </code>
                <button
                  onClick={() => copyToClipboard(newToken)}
                  className="p-2 hover:bg-gray-700 rounded flex-shrink-0"
                >
                  <ClipboardIcon className="w-5 h-5 text-gray-400" />
                </button>
              </div>
              <button
                onClick={() => setNewToken(null)}
                className="mt-3 text-sm text-yellow-400/70 hover:text-yellow-400"
              >
                I've saved it, dismiss this message
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info cards row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {/* Endpoint info */}
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-3">
            <GlobeAltIcon className="w-5 h-5 text-primary-400" />
            <h3 className="text-sm font-medium text-white">Export Endpoint</h3>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <code className="text-xs text-primary-400 bg-gray-900 px-2 py-1 rounded flex-1 truncate">
              GET /api/export/ipam
            </code>
            <button
              onClick={() => copyToClipboard(`${window.location.origin}/api/export/ipam`)}
              className="p-1 hover:bg-gray-700 rounded flex-shrink-0"
            >
              <ClipboardIcon className="w-4 h-4 text-gray-400" />
            </button>
          </div>
          <p className="text-xs text-gray-500">
            Header: <code className="text-gray-400">Authorization: Bearer tm_sk_...</code>
          </p>
        </div>

        {/* Stats */}
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-3">
            <KeyIcon className="w-5 h-5 text-green-400" />
            <h3 className="text-sm font-medium text-white">Active Keys</h3>
          </div>
          <div className="text-3xl font-bold text-white">
            {apiKeys?.filter(k => k.isActive).length || 0}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            {apiKeys?.length || 0} total keys configured
          </p>
        </div>

        {/* Security info */}
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheckIcon className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm font-medium text-white">Security</h3>
          </div>
          <p className="text-xs text-gray-400">
            Keys are hashed using SHA-256. Only the prefix is stored for identification.
            Restrict IPs for production use.
          </p>
        </div>
      </div>

      {/* API Keys list */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : apiKeys?.length === 0 ? (
        <div className="text-center py-12 bg-gray-800 rounded-xl border border-gray-700">
          <KeyIcon className="w-12 h-12 mx-auto mb-4 text-gray-600" />
          <p className="text-gray-400">No API Keys configured</p>
          <p className="text-sm text-gray-500">Create one to allow GridIPAM to fetch container IPs</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {apiKeys?.map((key) => (
            <div
              key={key.id}
              className="bg-gray-800 rounded-xl p-4 border border-gray-700"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-lg ${
                      key.isActive ? 'bg-green-500/20' : 'bg-gray-700'
                    }`}
                  >
                    <KeyIcon
                      className={`w-5 h-5 ${
                        key.isActive ? 'text-green-400' : 'text-gray-500'
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{key.name}</span>
                      {key.isActive ? (
                        <span className="px-2 py-0.5 text-xs rounded bg-green-500/20 text-green-400">
                          Active
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs rounded bg-gray-700 text-gray-400">
                          Disabled
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 font-mono">{key.keyPrefix}...</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* Toggle */}
                  <button
                    onClick={() => toggleMutation.mutate(key.id)}
                    disabled={toggleMutation.isPending}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      key.isActive ? 'bg-green-600' : 'bg-gray-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        key.isActive ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>

                  {/* Delete */}
                  <button
                    onClick={() => {
                      if (confirm(`Revoke API Key "${key.name}"? This cannot be undone.`)) {
                        deleteMutation.mutate(key.id);
                      }
                    }}
                    disabled={deleteMutation.isPending}
                    className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg"
                  >
                    <TrashIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Details */}
              <div className="mt-3 pt-3 border-t border-gray-700 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-gray-500 block mb-1">Scopes</span>
                  <div className="flex flex-wrap gap-1">
                    {key.scopes.map((scope) => (
                      <span
                        key={scope}
                        className="px-1.5 py-0.5 bg-gray-700 rounded text-gray-300"
                      >
                        {scope}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="text-gray-500 block mb-1">Allowed IPs</span>
                  <span className="text-gray-300">
                    {key.allowedIps?.length > 0 ? key.allowedIps.join(', ') : 'All'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block mb-1">Last Used</span>
                  <span className="text-gray-300">
                    {key.lastUsedAt ? formatDate(key.lastUsedAt) : 'Never'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block mb-1">Usage Count</span>
                  <span className="text-gray-300">{key.usageCount || 0} requests</span>
                </div>
              </div>

              {key.description && (
                <p className="mt-2 text-xs text-gray-500">{key.description}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <CreateApiKeyModal
          onClose={() => setShowCreate(false)}
          onCreated={(token) => {
            setNewToken(token);
            setShowCreate(false);
            queryClient.invalidateQueries(['api-keys']);
          }}
        />
      )}
    </div>
  );
}

function CreateApiKeyModal({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scopes, setScopes] = useState(['export:read']);
  const [allowedIps, setAllowedIps] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const availableScopes = [
    { value: 'export:read', label: 'Full Export Access', description: 'Access all export endpoints' },
    { value: 'export:containers', label: 'Containers Only', description: 'Access container exports' },
    { value: 'export:services', label: 'Services Only', description: 'Access service exports' },
    { value: 'export:routes', label: 'Routes Only', description: 'Access route exports' },
    { value: 'export:networks', label: 'Networks Only', description: 'Access network exports' },
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const data = {
        name: name.trim(),
        description: description.trim() || undefined,
        scopes,
        allowedIps: allowedIps
          .split(',')
          .map((ip) => ip.trim())
          .filter(Boolean),
        expiresAt: expiresAt || undefined,
      };

      const response = await apiKeysApi.create(data);
      toast.success('API Key created');
      onCreated(response.data.token);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create API key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleScope = (scope) => {
    if (scope === 'export:read') {
      // If selecting export:read, remove all others
      setScopes(['export:read']);
    } else {
      // Remove export:read if selecting specific scopes
      const newScopes = scopes.filter((s) => s !== 'export:read');
      if (newScopes.includes(scope)) {
        setScopes(newScopes.filter((s) => s !== scope));
      } else {
        setScopes([...newScopes, scope]);
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-xl p-6 w-full max-w-lg border border-gray-700">
        <h2 className="text-xl font-bold text-white mb-4">Create API Key</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="GridIPAM Production"
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Used by GridIPAM to sync container IPs"
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
            />
          </div>

          {/* Scopes */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Permissions
            </label>
            <div className="space-y-2">
              {availableScopes.map((scope) => (
                <label
                  key={scope.value}
                  className={`flex items-start gap-3 p-2 rounded-lg cursor-pointer border ${
                    scopes.includes(scope.value)
                      ? 'border-primary-500 bg-primary-500/10'
                      : 'border-gray-700 hover:border-gray-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope.value)}
                    onChange={() => toggleScope(scope.value)}
                    className="mt-0.5 rounded bg-gray-900 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <div>
                    <span className="text-white text-sm">{scope.label}</span>
                    <p className="text-xs text-gray-500">{scope.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Allowed IPs */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Allowed IPs (optional)
            </label>
            <input
              type="text"
              value={allowedIps}
              onChange={(e) => setAllowedIps(e.target.value)}
              placeholder="192.168.1.10, 10.0.0.0/24"
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              Comma-separated. Leave empty to allow all IPs.
            </p>
          </div>

          {/* Expiration */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Expires (optional)
            </label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-primary-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              Leave empty for no expiration.
            </p>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-white"></div>
                  Creating...
                </>
              ) : (
                <>
                  <KeyIcon className="w-4 h-4" />
                  Create API Key
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
