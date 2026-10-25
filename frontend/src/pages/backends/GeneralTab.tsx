// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Backend } from '../../types/models';
import { PencilIcon } from '@heroicons/react/24/outline';
import { INPUT_CLASS } from '../../lib/ui';
import { canEditBackend, portRange } from '../../lib/backendAccess';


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
  const { t } = useTranslation(['backends', 'common']);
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
      tags: tagsInput.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
    });
    setIsEditing(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('backends:general.information')}</h2>
        {!isEditing && canEditBackend(backend.access) && (
          <button onClick={() => setIsEditing(true)} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg" aria-label={t('common:edit')}>
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {!canEditBackend(backend.access) && (
        <p className="mb-4 text-sm rounded-lg p-3 border text-warning bg-warning-bg border-warning-border" data-testid="backend-access-notice">
          {portRange(backend.access) ? t('backends:access.noticePorts', { start: portRange(backend.access)![0], end: portRange(backend.access)![1] }) : t('backends:access.notice')}
        </p>
      )}
      {isEditing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-content-secondary mb-1">{t('backends:general.name')}</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label className="block text-sm text-content-secondary mb-1">{t('backends:general.host')}</label>
              <input type="text" value={host} onChange={(e) => setHost(e.target.value)} className={`${INPUT_CLASS} disabled:opacity-60`}
                disabled={!!backend.meshNodeId} aria-describedby={backend.meshNodeId ? 'backend-host-managed' : undefined} />
              {backend.meshNodeId && <p id="backend-host-managed" className="text-xs text-content-muted mt-1">{t('backends:general.hostManaged')}</p>}
            </div>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('backends:general.description')}</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('backends:general.tags')} ({t('backends:form.tagsHelp')})</label>
            <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={isSaving || !name.trim() || !host.trim()}
              className="px-4 py-2 bg-primary-700 hover:bg-primary-800 rounded-lg text-white disabled:opacity-50">
              {isSaving ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <InfoCard label={t('backends:general.name')} value={backend.name} />
            <InfoCard label={t('backends:general.host')} value={backend.host} />
          </div>
          {backend.description && (
            <div className="p-4 bg-surface-tertiary rounded-lg mb-4">
              <p className="text-xs text-content-muted mb-1">{t('backends:general.description')}</p>
              <p className="text-base text-content-primary">{backend.description}</p>
            </div>
          )}
          {backend.tags && backend.tags.length > 0 && (
            <div className="p-4 bg-surface-tertiary rounded-lg">
              <p className="text-xs text-content-muted mb-2">{t('backends:general.tags')}</p>
              <div className="flex flex-wrap gap-2">
                {backend.tags.map((tag) => (
                  <span key={tag} className="text-xs px-2 py-1 rounded bg-primary-500/20 text-link-hover">{tag}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
