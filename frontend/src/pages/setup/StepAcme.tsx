// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import SetupInfo, { Field, StepError } from './SetupInfo';
import { INPUT_CLASS, type StepProps } from './setupTypes';

/**
 * Certificates: the ACME contact email is MANDATORY (prefilled with the admin's) — without it no
 * Let's Encrypt resolver is generated and HTTPS silently fails. DNS credentials / hub come later.
 */
export default function StepAcme({ values, onChange, error }: StepProps<'acme'>) {
  const { t } = useTranslation(['setup']);
  return (
    <div className="space-y-5">
      <SetupInfo title={t('setup:acme.infoTitle')}>
        <p>{t('setup:acme.info1')}</p>
        <p>{t('setup:acme.info2')}</p>
      </SetupInfo>
      <StepError message={error} />
      <Field id="setup-acme-email" label={`${t('setup:acme.email')} *`} hint={t('setup:acme.emailHint')}>
        <input id="setup-acme-email" type="email" required value={values.acmeEmail} onChange={(e) => onChange({ acmeEmail: e.target.value })} className={INPUT_CLASS} />
      </Field>
      <fieldset>
        <legend className="block text-sm text-content-secondary mb-2">{t('setup:acme.server')}</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['production', 'staging'] as const).map((preset) => (
            <label key={preset} className={`cursor-pointer rounded-lg border p-4 ${values.acmeServer === preset ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary bg-surface-tertiary'}`}>
              <input type="radio" name="acmeServer" value={preset} checked={values.acmeServer === preset} onChange={() => onChange({ acmeServer: preset })} className="mr-2" />
              <span className="text-content-primary font-medium">{t(`setup:acme.${preset}`)}</span>
              <p className="mt-1 text-xs text-content-muted">{t(`setup:acme.${preset}Hint`)}</p>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-content-muted">{t('setup:acme.later')}</p>
    </div>
  );
}
