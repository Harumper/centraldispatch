// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { Backend } from '../../types/models';
import { TrashIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import Gate from '../../components/Gate';

interface AdvancedTabProps {
  backend: Backend;
  onDelete: () => void;
  isDeleting?: boolean;
}

/**
 * Danger zone — the ONE place a backend is deleted, local or remote (a remote one is revoked by the
 * VPN module along the way: backendApi.delete follows its 409 REMOTE_BACKEND). Hard block while a
 * service still uses it: the services are listed, each opening its page (as in the Usage tab).
 */
export default function BackendAdvancedTab({ backend, onDelete, isDeleting }: AdvancedTabProps) {
  const { t } = useTranslation('backends');
  const navigate = useNavigate();
  const junctions = backend.services ?? [];
  const canDelete = junctions.length === 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('advanced.dangerZone')}</h2>
        <div className="p-6 bg-red-500/5 border border-danger-border rounded-lg">
          <div className="flex items-start gap-3 mb-4">
            <ExclamationTriangleIcon className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-content-primary font-medium">{t('advanced.deleteTitle')}</p>
              <p className="text-sm text-content-secondary mt-1">
                {t('advanced.deleteDescription')}
              </p>
            </div>
          </div>
          {!canDelete && (
            <div className="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg" data-testid="delete-blocked">
              <p className="text-sm text-yellow-400">{t('advanced.usedBy', { count: junctions.length })}</p>
              <ul className="mt-2 space-y-1">
                {junctions.map((j) => (
                  <li key={j.id}>
                    <button type="button" className="text-sm text-content-primary underline hover:text-primary-400" disabled={!j.service}
                      onClick={() => j.service && navigate(`/services/${j.service.id}`)}>
                      {j.service?.name ?? '—'} <span className="font-mono text-content-secondary">(:{j.port})</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Gate permission="backends:delete">
            <button onClick={onDelete} disabled={!canDelete || isDeleting}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg text-white disabled:opacity-50 disabled:cursor-not-allowed">
              <TrashIcon className="h-4 w-4" />
              {isDeleting ? t('button.deleting') : t('button.deleteBackend')}
            </button>
          </Gate>
        </div>
      </div>
    </div>
  );
}
