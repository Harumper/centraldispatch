// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import SetupInfo, { Field, StepError } from './SetupInfo';
import { INPUT_CLASS, type StepProps } from './setupTypes';

/** First Traefik instance: always a Master (the public entry point); dispatchers come later. */
export default function StepMaster({ values, onChange, error }: StepProps<'master'>) {
  const { t } = useTranslation(['setup']);
  return (
    <div className="space-y-5">
      <SetupInfo title={t('setup:master.infoTitle')}>
        <p>{t('setup:master.info1')}</p>
        <p>{t('setup:master.info2')}</p>
        <p>{t('setup:master.info3')}</p>
      </SetupInfo>
      <StepError message={error} />
      <Field id="setup-master-name" label={t('setup:master.name')} hint={t('setup:master.nameHint')}>
        <input id="setup-master-name" type="text" required value={values.name} onChange={(e) => onChange({ name: e.target.value })} className={INPUT_CLASS} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="setup-http" label={t('setup:master.httpPort')}>
          <input id="setup-http" type="number" min={1} max={65535} required value={values.httpPort} onChange={(e) => onChange({ httpPort: e.target.value })} className={INPUT_CLASS} />
        </Field>
        <Field id="setup-https" label={t('setup:master.httpsPort')}>
          <input id="setup-https" type="number" min={1} max={65535} required value={values.httpsPort} onChange={(e) => onChange({ httpsPort: e.target.value })} className={INPUT_CLASS} />
        </Field>
      </div>
      <p className="text-xs text-content-muted">{t('setup:master.portsHint')}</p>
      <p className="text-xs text-content-muted">{t('setup:master.networkNote')}</p>
    </div>
  );
}
