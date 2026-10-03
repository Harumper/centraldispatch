// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { KeyIcon } from '@heroicons/react/24/outline';
import SetupInfo, { Field, StepError } from './SetupInfo';
import { INPUT_CLASS, type StepProps } from './setupTypes';
import type { AuthProviders } from '../../services/api';

interface Props extends StepProps<'admin'> { auth: AuthProviders; onKeycloakLogin: () => void; claimEmail?: string | null }

/**
 * First administrator. Local auth on: email / name / password / install token (pasted from
 * the API container logs). Keycloak only: no form, the first SSO account becomes admin.
 */
export default function StepAdmin({ values, onChange, error, auth, onKeycloakLogin, claimEmail }: Props) {
  const { t } = useTranslation(['setup']);
  // Signed in through Keycloak, still pending: the install token turns this account into the first admin.
  if (claimEmail) {
    return (
      <div className="space-y-5">
        <SetupInfo title={t('setup:admin.claimTitle')}><p>{t('setup:admin.claimInfo', { email: claimEmail })}</p></SetupInfo>
        <StepError message={error} />
        <TokenField value={values.token} onChange={(token) => onChange({ token })} />
      </div>
    );
  }
  if (!auth.local) {
    return (
      <div className="space-y-5">
        <SetupInfo title={t('setup:admin.keycloakTitle')}><p>{t('setup:admin.keycloakOnly')}</p></SetupInfo>
        <button type="button" onClick={onKeycloakLogin} className="px-6 py-3 bg-primary-600 hover:bg-primary-700 rounded-lg text-white font-medium">{t('setup:admin.keycloakButton')}</button>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <SetupInfo title={t('setup:admin.infoTitle')}>
        <p>{t('setup:admin.info1')}</p>
        <p>{t('setup:admin.info2')}</p>
      </SetupInfo>
      <StepError message={error} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field id="setup-email" label={t('setup:admin.email')}>
          <input id="setup-email" type="email" required autoComplete="username" value={values.email} onChange={(e) => onChange({ email: e.target.value })} className={INPUT_CLASS} />
        </Field>
        <Field id="setup-name" label={t('setup:admin.name')}>
          <input id="setup-name" type="text" required maxLength={120} value={values.name} onChange={(e) => onChange({ name: e.target.value })} className={INPUT_CLASS} />
        </Field>
        <Field id="setup-password" label={t('setup:admin.password')} hint={t('setup:admin.passwordHint')}>
          <input id="setup-password" type="password" required minLength={12} autoComplete="new-password" value={values.password} onChange={(e) => onChange({ password: e.target.value })} className={INPUT_CLASS} />
        </Field>
        <Field id="setup-confirm" label={t('setup:admin.confirm')}>
          <input id="setup-confirm" type="password" required minLength={12} autoComplete="new-password" value={values.confirm} onChange={(e) => onChange({ confirm: e.target.value })} className={INPUT_CLASS} />
        </Field>
      </div>
      <TokenField value={values.token} onChange={(token) => onChange({ token })} />
      {auth.keycloak && (
        <p className="text-xs text-content-muted">{t('setup:admin.keycloakAlso')} <button type="button" onClick={onKeycloakLogin} className="text-primary-400 hover:text-primary-300 underline">{t('setup:admin.keycloakButton')}</button></p>
      )}
    </div>
  );
}

/** The install token box (pasted from the API container logs), shared by the local and Keycloak paths. */
function TokenField({ value, onChange }: { value: string; onChange: (token: string) => void }) {
  const { t } = useTranslation(['setup']);
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
      <p className="flex items-center gap-2 text-sm font-medium text-amber-300"><KeyIcon className="h-4 w-4" /> {t('setup:admin.tokenTitle')}</p>
      <p className="text-xs text-content-secondary">{t('setup:admin.tokenHelp')}</p>
      <pre className="text-xs bg-surface-tertiary rounded px-3 py-2 text-content-primary overflow-x-auto">docker logs traefik-manager-api 2&gt;&amp;1 | grep -A 4 FIRST-RUN</pre>
      <Field id="setup-token" label={t('setup:admin.token')}>
        <input id="setup-token" type="text" required autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value.trim())} className={`${INPUT_CLASS} font-mono`} />
      </Field>
    </div>
  );
}
