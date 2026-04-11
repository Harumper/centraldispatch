import { useState, FormEvent } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';

export interface BackendFormData {
  name: string;
  host: string;
  description: string;
  tags: string[];
}

interface BackendFormProps {
  initial?: Partial<BackendFormData>;
  onSubmit: (data: BackendFormData) => void;
  onClose: () => void;
  isSubmitting?: boolean;
  title?: string;
}

const INPUT_CLASS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function BackendForm({ initial, onSubmit, onClose, isSubmitting, title }: BackendFormProps) {
  const [name, setName] = useState(initial?.name || '');
  const [host, setHost] = useState(initial?.host || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [tagsInput, setTagsInput] = useState((initial?.tags || []).join(', '));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      host: host.trim(),
      description: description.trim(),
      tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-surface-secondary rounded-xl p-6 w-full max-w-lg mx-4 border border-border">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-semibold text-content-primary">{title || 'Add backend'}</h3>
          <button onClick={onClose} type="button" className="p-1 text-content-secondary hover:text-content-primary">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="nuc-prod-01" className={INPUT_CLASS} required autoFocus />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Host (IP or hostname) *</label>
            <input type="text" value={host} onChange={(e) => setHost(e.target.value)}
              placeholder="10.0.20.5 or server.local" className={INPUT_CLASS} required />
            <p className="text-xs text-content-muted mt-1">No port, no protocol — those are per-service.</p>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Description</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description" className={INPUT_CLASS} />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Tags</label>
            <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)}
              placeholder="prod, vm, linux" className={INPUT_CLASS} />
            <p className="text-xs text-content-muted mt-1">Comma separated</p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-content-secondary hover:text-content-primary">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting || !name.trim() || !host.trim()}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {isSubmitting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
