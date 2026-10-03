// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { NewUserProvider } from './userProviders';

interface Props { available: NewUserProvider[]; value: NewUserProvider; onChange: (p: NewUserProvider) => void; disabled?: boolean }

/** How the new user will sign in. Only the providers enabled on the server are offered; one alone needs no choice. */
export default function ProviderChoice({ available, value, onChange, disabled }: Props) {
  const { t } = useTranslation(['users']);
  if (available.length < 2) {
    return available.length === 1 ? <p className="text-sm text-content-secondary" data-testid="provider-fixed">{t(`users:form.provider.${available[0]}`)} — {t(`users:form.provider.${available[0]}Hint`)}</p> : null;
  }
  return (
    <fieldset>
      <legend className="block text-sm text-content-secondary mb-2">{t('users:form.provider.label')}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {available.map((p) => (
          <label key={p} className={`cursor-pointer rounded-lg border p-4 ${value === p ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary bg-surface-tertiary'}`}>
            <input type="radio" name="provider" value={p} checked={value === p} onChange={() => onChange(p)} disabled={disabled} className="mr-2" />
            <span className="text-content-primary font-medium">{t(`users:form.provider.${p}`)}</span>
            <p className="mt-1 text-xs text-content-muted">{t(`users:form.provider.${p}Hint`)}</p>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
