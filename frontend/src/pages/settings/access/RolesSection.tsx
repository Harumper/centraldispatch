// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › Access › Roles — READ ONLY: the roles the server knows (GET /users/roles, the endpoint the UI never used),
 * each with what it may do; a role is given on a user's page. CLIENT only when the delegation module is on (server-side).
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { usersApi } from '../../../services/api';
import SettingsSection from '../../../components/settings/SettingsSection';

interface RolesPayload { roles: string[]; roleInfo?: Record<string, { name: string; description: string; level: number }> }
const LABEL: Record<string, string> = { ADMIN: 'users:form.roleAdmin', OPERATOR: 'users:form.roleOperator', VIEWER: 'users:form.roleViewer', CLIENT: 'users:form.roleClient' };

export default function RolesSection() {
  const { t } = useTranslation(['settings', 'users', 'common']);
  const { data, isLoading, isError } = useQuery<RolesPayload>({ queryKey: ['user-roles'], queryFn: () => usersApi.getRoles() as Promise<RolesPayload> });
  return (
    <SettingsSection title={t('settings:access.roles.title')} help={t('settings:access.roles.help')} testId="access-roles">
      {isLoading && <p className="text-sm text-content-muted">{t('common:loading')}</p>}
      {isError && <p className="text-sm text-danger">{t('settings:access.roles.loadFailed')}</p>}
      {data && (
        <ul className="divide-y divide-border border border-border rounded-lg">
          {data.roles.map((r) => (
            <li key={r} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3" data-testid={`role-${r}`}>
              <span className="text-xs px-2 py-0.5 rounded badge-neutral font-mono">{r}</span>
              <span className="text-sm text-content-primary">{LABEL[r] ? t(LABEL[r]) : data.roleInfo?.[r]?.name ?? r}</span>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
