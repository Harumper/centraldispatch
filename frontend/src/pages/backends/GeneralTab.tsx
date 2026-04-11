import { useState, useEffect } from 'react';
import type { Backend } from '../../types/models';
import { PencilIcon } from '@heroicons/react/24/outline';

const INPUT_CLASS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-4 bg-surface-tertiary rounded-lg">
      <p className="text-xs text-content-muted mb-1">{label}</p>
      <p className="text-base text-content-primary font-mono">{value}</p>
    </div>
  );
}

interface GeneralTabProps {
  backend: Backend;
  onSave: (data: { name: string; host: string; description: string; tags: string[] }) => void;
  isSaving?: boolean;
}

export default function BackendGeneralTab({ backend, onSave, isSaving }: GeneralTabProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(backend.name);
  const [host, setHost] = useState(backend.host);
  const [description, setDescription] = useState(backend.description || '');
  const [tagsInput, setTagsInput] = useState((backend.tags || []).join(', '));

  useEffect(() => {
    setName(backend.name);
    setHost(backend.host);
    setDescription(backend.description || '');
    setTagsInput((backend.tags || []).join(', '));
  }, [backend]);

  const handleSave = () => {
    onSave({
      name: name.trim(),
      host: host.trim(),
      description: description.trim(),
      tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
    });
    setIsEditing(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">Information</h2>
        {!isEditing && (
          <button onClick={() => setIsEditing(true)} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg">
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-content-secondary mb-1">Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label className="block text-sm text-content-secondary mb-1">Host</label>
              <input type="text" value={host} onChange={(e) => setHost(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Description</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Tags (comma separated)</label>
            <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-content-secondary hover:text-content-primary">Cancel</button>
            <button onClick={handleSave} disabled={isSaving || !name.trim() || !host.trim()}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <InfoCard label="Name" value={backend.name} />
            <InfoCard label="Host" value={backend.host} />
          </div>
          {backend.description && (
            <div className="p-4 bg-surface-tertiary rounded-lg mb-4">
              <p className="text-xs text-content-muted mb-1">Description</p>
              <p className="text-base text-content-primary">{backend.description}</p>
            </div>
          )}
          {backend.tags && backend.tags.length > 0 && (
            <div className="p-4 bg-surface-tertiary rounded-lg">
              <p className="text-xs text-content-muted mb-2">Tags</p>
              <div className="flex flex-wrap gap-2">
                {backend.tags.map((t) => (
                  <span key={t} className="text-xs px-2 py-1 rounded bg-primary-500/20 text-primary-300">{t}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
