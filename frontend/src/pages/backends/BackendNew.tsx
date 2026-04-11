import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { backendApi } from '../../services/api';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const INPUT_OK = 'border-border-secondary';
const INPUT_ERR = 'border-red-500';

const SS_PENDING_BACKEND = 'pendingBackendId';

interface FieldErrors {
  name?: string;
  host?: string;
}

function getReturnHint(returnTo: string | null): { label: string; to: string } | null {
  if (!returnTo) return null;
  if (returnTo.startsWith('/services/new')) return { label: 'service creation', to: returnTo };
  if (returnTo.startsWith('/services/')) return { label: 'service settings', to: returnTo };
  return { label: 'the previous page', to: returnTo };
}

export default function BackendNew() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});

  const isDirty = !!(name || host || description || tagsInput);
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => backendApi.create(data),
    onSuccess: (r) => {
      toast.success('Backend created');
      queryClient.invalidateQueries({ queryKey: ['backends'] });
      const newId = r.data?.id as string | undefined;
      if (returnTo && newId) {
        sessionStorage.setItem(SS_PENDING_BACKEND, newId);
        navigate(returnTo);
      } else if (newId) {
        navigate(`/backends/${newId}`);
      } else {
        navigate('/backends');
      }
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to create backend'),
  });

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!name.trim()) e.name = 'Name is required';
    if (!host.trim()) e.host = 'Host is required';
    return e;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) return;
    createMutation.mutate({
      name: name.trim(),
      host: host.trim(),
      description: description.trim() || null,
      tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    if (returnTo) navigate(returnTo);
    else navigate('/backends');
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title="New backend"
          description="A backend represents a reusable host that can be attached to multiple services."
          icon={ServerStackIcon}
          crumbs={[{ label: 'Backends', to: '/backends' }, { label: 'New' }]}
          returnHint={getReturnHint(returnTo)}
        />

        <form onSubmit={handleSubmit}
          className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6">
          <div>
            <label htmlFor="backend-name" className="block text-sm text-content-secondary mb-1">Name *</label>
            <input
              id="backend-name"
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); if (errors.name) setErrors({ ...errors, name: undefined }); }}
              placeholder="nuc-prod-01"
              className={`${INPUT_CLASS} ${errors.name ? INPUT_ERR : INPUT_OK}`}
              disabled={busy}
              autoFocus
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'backend-name-error' : 'backend-name-help'}
            />
            {errors.name ? (
              <p id="backend-name-error" className="text-xs text-red-400 mt-1">{errors.name}</p>
            ) : (
              <p id="backend-name-help" className="text-xs text-content-muted mt-1">A friendly identifier for this server.</p>
            )}
          </div>

          <div>
            <label htmlFor="backend-host" className="block text-sm text-content-secondary mb-1">Host (IP or hostname) *</label>
            <input
              id="backend-host"
              type="text"
              value={host}
              onChange={(e) => { setHost(e.target.value); if (errors.host) setErrors({ ...errors, host: undefined }); }}
              placeholder="10.0.20.5 or server.local"
              className={`${INPUT_CLASS} ${errors.host ? INPUT_ERR : INPUT_OK}`}
              disabled={busy}
              aria-invalid={!!errors.host}
              aria-describedby={errors.host ? 'backend-host-error' : 'backend-host-help'}
            />
            {errors.host ? (
              <p id="backend-host-error" className="text-xs text-red-400 mt-1">{errors.host}</p>
            ) : (
              <p id="backend-host-help" className="text-xs text-content-muted mt-1">
                Just the host — no port, no protocol. Those are set per service when you attach this backend.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="backend-description" className="block text-sm text-content-secondary mb-1">Description</label>
            <input
              id="backend-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              className={`${INPUT_CLASS} ${INPUT_OK}`}
              disabled={busy}
            />
          </div>

          <div>
            <label htmlFor="backend-tags" className="block text-sm text-content-secondary mb-1">Tags</label>
            <input
              id="backend-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="prod, vm, linux"
              className={`${INPUT_CLASS} ${INPUT_OK}`}
              disabled={busy}
            />
            <p className="text-xs text-content-muted mt-1">Comma separated.</p>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={busy}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {busy ? 'Creating...' : 'Create backend'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
