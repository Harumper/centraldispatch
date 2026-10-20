// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { Backend } from '../../types/models';
import DangerZone from '../../components/DangerZone';

interface BackendDangerZoneProps {
  backend: Backend;
  onDelete: () => void;
  isDeleting?: boolean;
}

/**
 * Danger zone — the ONE place a backend is deleted, local or remote (a remote one is revoked by the
 * VPN module along the way: backendApi.delete follows its 409 REMOTE_BACKEND). Hard block while a
 * service still uses it: the services are listed, each opening its page (as in the Usage tab).
 * The shared DangerZone, at the bottom of the page (DetailLayout's slot) — no « Advanced » tab any more.
 */
export default function BackendDangerZone({ backend, onDelete, isDeleting }: BackendDangerZoneProps) {
  const { t } = useTranslation('backends');
  const navigate = useNavigate();
  const junctions = backend.services ?? [];
  const canDelete = junctions.length === 0;

  return (
    <DangerZone heading={t('advanced.deleteTitle')} description={t('advanced.deleteDescription')}
      action={{ label: t('button.deleteBackend'), pendingLabel: t('button.deleting'), onClick: onDelete, disabled: !canDelete, pending: isDeleting, permission: 'backends:delete' }}>
      {!canDelete && (
        <div className="p-3 bg-warning-bg border border-warning-border rounded-lg" data-testid="delete-blocked">
          <p className="text-sm text-warning">{t('advanced.usedBy', { count: junctions.length })}</p>
          <ul className="mt-2 space-y-1">
            {junctions.map((j) => (
              <li key={j.id}>
                <button type="button" className="text-sm text-content-primary underline hover:text-link" disabled={!j.service}
                  onClick={() => j.service && navigate(`/services/${j.service.id}`)}>
                  {j.service?.name ?? '—'} <span className="font-mono text-content-secondary">(:{j.port})</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </DangerZone>
  );
}
