import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ArrowLeftIcon,
  ServerStackIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { backendApi } from '../../services/api';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

/** sessionStorage keys used by BackendSelector to auto-pick the new backend */
const SS_PENDING_BACKEND = 'pendingBackendId';

export default function BackendNew() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');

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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      name: name.trim(),
      host: host.trim(),
      description: description.trim() || null,
      tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
    });
  };

  const handleCancel = () => {
    if (returnTo) navigate(returnTo);
    else navigate('/backends');
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button
        onClick={handleCancel}
        className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Back
      </button>

      <div className="flex items-center gap-4 mb-8">
        <div className="p-4 rounded-xl bg-primary-500/20">
          <ServerStackIcon className="h-8 w-8 text-primary-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-content-primary">New backend</h1>
          <p className="text-content-secondary mt-1">
            A backend represents a reusable host that can be attached to multiple services.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6"
      >
        <div>
          <label className="block text-sm text-content-secondary mb-1">Name *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="nuc-prod-01"
            className={INPUT_CLASS}
            required
            autoFocus
          />
          <p className="text-xs text-content-muted mt-1">A friendly identifier for this server.</p>
        </div>

        <div>
          <label className="block text-sm text-content-secondary mb-1">Host (IP or hostname) *</label>
          <input
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="10.0.20.5 or server.local"
            className={INPUT_CLASS}
            required
          />
          <p className="text-xs text-content-muted mt-1">
            Just the host — no port, no protocol. Those are set per service when you attach this backend.
          </p>
        </div>

        <div>
          <label className="block text-sm text-content-secondary mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-sm text-content-secondary mb-1">Tags</label>
          <input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="prod, vm, linux"
            className={INPUT_CLASS}
          />
          <p className="text-xs text-content-muted mt-1">Comma separated.</p>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-border">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 text-content-secondary hover:text-content-primary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={createMutation.isPending || !name.trim() || !host.trim()}
            className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50"
          >
            {createMutation.isPending ? 'Creating...' : 'Create backend'}
          </button>
        </div>
      </form>
    </div>
  );
}
