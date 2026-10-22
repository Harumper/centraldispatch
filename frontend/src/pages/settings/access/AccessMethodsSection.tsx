// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › Access › Sign-in methods — READ ONLY: which methods the server offers (GET /auth/providers: local,
 * Keycloak usable / unavailable / off), where each is set (the server's .env — the app never edits it), and where the
 * accounts themselves are managed (Users; a delegated perimeter from each user's page, Pro).
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { authApi } from '../../../services/api';
import { useFeatures } from '../../../hooks/useFeatures';
import SettingsSection from '../../../components/settings/SettingsSection';

const Row = ({ label, state, cls, source, testId }: { label: string; state: string; cls: string; source: string; testId: string }) => (
  <div className="contents" data-testid={testId}>
    <dt className="text-sm font-medium text-content-secondary sm:pt-0.5">{label}</dt>
    <dd className="flex flex-wrap items-center gap-2 text-sm"><span className={`text-xs px-2 py-0.5 rounded ${cls}`}>{state}</span><span className="text-xs text-content-muted font-mono">{source}</span></dd>
  </div>
);

export default function AccessMethodsSection() {
  const { t } = useTranslation(['settings']);
  const { delegation } = useFeatures();
  const { data: p, isLoading } = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, staleTime: 60_000 });
  const kc = !p ? null : p.keycloak ? ['usable', 'badge-success'] : p.keycloakUnavailable ? ['unavailable', 'badge-warning'] : ['disabled', 'badge-neutral'];
  return (
    <SettingsSection title={t('settings:access.methods.title')} help={t('settings:access.methods.help')} testId="access-methods">
      {isLoading ? <p className="text-sm text-content-muted">{t('common:loading')}</p> : p && (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <Row testId="access-method-local" label={t('settings:access.methods.local')} state={t(p.local ? 'settings:access.methods.on' : 'settings:access.methods.off')}
            cls={p.local ? 'badge-success' : 'badge-neutral'} source="LOCAL_AUTH_ENABLED" />
          <Row testId="access-method-keycloak" label="Keycloak (SSO)" state={t(`settings:keycloak.status.${kc![0]}`)} cls={kc![1]} source="KEYCLOAK_ENABLED" />
        </dl>
      )}
      <p className="text-sm text-content-secondary" data-testid="access-users-link">
        {t('settings:access.usersHint')} <Link to="/users" className="text-link hover:text-link-hover">{t('settings:access.usersLink')}</Link>
        {delegation && <> — {t('settings:access.methods.delegation')}</>}
      </p>
    </SettingsSection>
  );
}
