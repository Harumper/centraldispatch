// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { authApi } from '../../services/api';
import type { User } from '../../types/models';

/**
 * Lockout visibility on the Users page:
 *  - who cannot sign in with the current login settings (after a flag change);
 *  - what turning each enabled method off would cut, since flags are env vars that take
 *    effect at restart — the UI can warn, not prevent. The emergency account stays the net.
 */
export default function UserAccessAlerts({ users }: { users: User[] }) {
  const { t } = useTranslation(['users']);
  const { data: providers } = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, staleTime: 60_000 });
  const active = users.filter((u) => u.status === 'ACTIVE' && u.authProvider !== 'emergency');
  const lockedOut = active.filter((u) => u.hasAccess === false);
  const lockedAdmins = lockedOut.filter((u) => u.role === 'ADMIN').length;
  const count = (kinds: string[]) => {
    const hit = active.filter((u) => kinds.includes(u.authProvider ?? ''));
    return { n: hit.length, admins: hit.filter((u) => u.role === 'ADMIN').length };
  };
  const ifKeycloakOff = providers?.keycloak ? count(['sso', 'pending_sso']) : null;
  const ifLocalOff = providers?.local ? count(['local']) : null;

  return (
    <div className="space-y-2">
      {lockedOut.length > 0 && (
        <div role="alert" className="bg-danger-bg border border-danger-border rounded-lg p-3 flex items-start gap-3" data-testid="lockout-banner">
          <ExclamationTriangleIcon className="h-5 w-5 text-danger flex-shrink-0" />
          <span className="text-sm text-danger">{t('users:access.lockedOut', { count: lockedOut.length, admins: lockedAdmins })}</span>
        </div>
      )}
      {(ifKeycloakOff?.n || ifLocalOff?.n) ? (
        <details className="bg-surface-secondary border border-border rounded-lg p-3 text-sm" data-testid="transition-warnings">
          <summary className="cursor-pointer flex items-center gap-2 text-content-secondary"><InformationCircleIcon className="h-4 w-4" /> {t('users:access.transitionsTitle')}</summary>
          <ul className="mt-2 ml-6 list-disc space-y-1 text-content-muted">
            {ifKeycloakOff?.n ? <li>{t('users:access.ifKeycloakOff', { count: ifKeycloakOff.n, admins: ifKeycloakOff.admins })}</li> : null}
            {ifLocalOff?.n ? <li>{t('users:access.ifLocalOff', { count: ifLocalOff.n, admins: ifLocalOff.admins })}</li> : null}
            <li>{t('users:access.restartNote')}</li>
          </ul>
        </details>
      ) : null}
    </div>
  );
}
