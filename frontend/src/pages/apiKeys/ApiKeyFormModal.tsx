import { useState } from 'react';
import { KeyIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { apiKeysApi } from '../../services/api';
import { AxiosError } from 'axios';

interface ApiKeyFormModalProps {
  onClose: () => void;
  onCreated: (token: string) => void;
}

interface AvailableScope {
  value: string;
  label: string;
  description: string;
}

interface CreateApiKeyData {
  name: string;
  description?: string;
  scopes: string[];
  allowedIps: string[];
  expiresAt?: string;
}

const availableScopes: AvailableScope[] = [
  { value: 'export:read', label: 'Full Export Access', description: 'Access all export endpoints' },
  { value: 'export:containers', label: 'Containers Only', description: 'Access container exports' },
  { value: 'export:services', label: 'Services Only', description: 'Access service exports' },
  { value: 'export:routes', label: 'Routes Only', description: 'Access route exports' },
  { value: 'export:networks', label: 'Networks Only', description: 'Access network exports' },
];

export default function ApiKeyFormModal({ onClose, onCreated }: ApiKeyFormModalProps) {
  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [scopes, setScopes] = useState<string[]>(['export:read']);
  const [allowedIps, setAllowedIps] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const data: CreateApiKeyData = {
        name: name.trim(),
        description: description.trim() || undefined,
        scopes,
        allowedIps: allowedIps
          .split(',')
          .map((ip) => ip.trim())
          .filter(Boolean),
        expiresAt: expiresAt || undefined,
      };

      const response = await apiKeysApi.create(data as unknown as Record<string, unknown>);
      toast.success('API Key created');
      onCreated(response.data.token);
    } catch (err) {
      const error = err as AxiosError<{ error?: string }>;
      toast.error(error.response?.data?.error || 'Failed to create API key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleScope = (scope: string): void => {
    if (scope === 'export:read') {
      setScopes(['export:read']);
    } else {
      const newScopes = scopes.filter((s) => s !== 'export:read');
      if (newScopes.includes(scope)) {
        setScopes(newScopes.filter((s) => s !== scope));
      } else {
        setScopes([...newScopes, scope]);
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50">
      <div className="bg-surface-secondary rounded-xl p-6 w-full max-w-lg border border-border">
        <h2 className="text-xl font-bold text-content-primary mb-4">Create API Key</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-content-secondary mb-1">
              Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
              placeholder="GridIPAM Production"
              className="w-full bg-surface-primary border border-border rounded-lg px-3 py-2 text-content-primary placeholder-content-muted focus:outline-none focus:border-primary-500"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-content-secondary mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDescription(e.target.value)}
              placeholder="Used by GridIPAM to sync container IPs"
              className="w-full bg-surface-primary border border-border rounded-lg px-3 py-2 text-content-primary placeholder-content-muted focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-content-secondary mb-2">Permissions</label>
            <div className="space-y-2">
              {availableScopes.map((scope) => (
                <label
                  key={scope.value}
                  className={`flex items-start gap-3 p-2 rounded-lg cursor-pointer border ${
                    scopes.includes(scope.value)
                      ? 'border-primary-500 bg-primary-500/10'
                      : 'border-border hover:border-border-secondary'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope.value)}
                    onChange={() => toggleScope(scope.value)}
                    className="mt-0.5 rounded bg-surface-primary border-border-secondary text-primary-500 focus:ring-primary-500"
                  />
                  <div>
                    <span className="text-content-primary text-sm">{scope.label}</span>
                    <p className="text-xs text-content-muted">{scope.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-content-secondary mb-1">Allowed IPs (optional)</label>
            <input
              type="text"
              value={allowedIps}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAllowedIps(e.target.value)}
              placeholder="192.168.1.10, 10.0.0.0/24"
              className="w-full bg-surface-primary border border-border rounded-lg px-3 py-2 text-content-primary placeholder-content-muted focus:outline-none focus:border-primary-500"
            />
            <p className="text-xs text-content-muted mt-1">Comma-separated. Leave empty to allow all IPs.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-content-secondary mb-1">Expires (optional)</label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setExpiresAt(e.target.value)}
              className="w-full bg-surface-primary border border-border rounded-lg px-3 py-2 text-content-primary focus:outline-none focus:border-primary-500"
            />
            <p className="text-xs text-content-muted mt-1">Leave empty for no expiration.</p>
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={onClose} className="px-4 py-2 text-content-secondary hover:text-content-primary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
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
