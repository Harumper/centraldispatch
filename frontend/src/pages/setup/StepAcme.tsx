// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import SetupInfo, { Field, StepError } from './SetupInfo';
import { INPUT_CLASS, type StepProps } from './setupTypes';

/** ACME basics: contact email + Let's Encrypt environment. DNS credential / hub are deferred to Settings. */
export default function StepAcme({ values, onChange, error }: StepProps<'acme'>) {
  const { t } = useTranslation(['setup']);
  return (
    <div className="space-y-5">
      <SetupInfo title={t('setup:acme.infoTitle')}>
        <p>{t('setup:acme.info1')}</p>
        <p>{t('setup:acme.info2')}</p>
      </SetupInfo>
      <StepError message={error} />
      <Field id="setup-acme-email" label={t('setup:acme.email')} hint={t('setup:acme.emailHint')}>
        <input id="setup-acme-email" type="email" value={values.acmeEmail} onChange={(e) => onChange({ acmeEmail: e.target.value })} className={INPUT_CLASS} />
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
      <p className="text-xs text-content-muted">{t('setup:acme.later')} <Link to="/settings?tab=certificates" className="text-primary-400 hover:text-primary-300 underline">{t('setup:common.settingsLink')}</Link></p>
    </div>
  );
}
