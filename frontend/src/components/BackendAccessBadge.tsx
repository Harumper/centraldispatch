// SPDX-License-Identifier: AGPL-3.0-or-later
/** P1 v2 — a scoped operator's access on a backend: a padlock « managed by the administrator » (LOCKED) or its port range. */
import { useTranslation } from 'react-i18next';
import { LockClosedIcon } from '@heroicons/react/24/outline';
import { portRange, type BackendAccess } from '../lib/backendAccess';

export default function BackendAccessBadge({ access }: { access?: BackendAccess | null }) {
  const { t } = useTranslation('backends');
  if (!access) return null;
  const range = portRange(access);
  if (access.mode === 'LOCKED') {
    return (
      <span className="text-xs px-2 py-0.5 rounded badge-warning inline-flex items-center gap-1" title={t('access.lockedHint')} data-testid="backend-access" data-mode="LOCKED">
        <LockClosedIcon className="h-3.5 w-3.5" aria-hidden="true" />{t('access.locked')}
      </span>
    );
  }
  if (!range) return null;
  return (
    <span className="text-xs px-2 py-0.5 rounded badge-info" title={t(access.mode === 'PORT_SCOPED' ? 'access.portScopedHint' : 'access.rangeHint', { start: range[0], end: range[1] })}
      data-testid="backend-access" data-mode={access.mode}>{t('access.ports', { start: range[0], end: range[1] })}</span>
  );
}
