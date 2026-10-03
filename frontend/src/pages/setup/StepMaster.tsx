// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import SetupInfo, { Field, StepError } from './SetupInfo';
import TopologyDiagram from '../../components/topology/TopologyDiagram';
import HostPortWarning from '../../components/HostPortWarning';
import useHostPortConflicts from '../../hooks/useHostPortConflicts';
import { INPUT_CLASS, type CreatedMaster, type StepProps } from './setupTypes';

interface Props extends StepProps<'master'> { created: CreatedMaster | null }

/** First Traefik instance: always a Master (the entry point, it can serve domains alone); dispatchers come later. */
export default function StepMaster({ values, onChange, error, created }: Props) {
  const { t } = useTranslation(['setup']);
  const hostConflicts = useHostPortConflicts([values.httpPort, values.httpsPort], { enabled: !created });
  return (
    <div className="space-y-5">
      <SetupInfo title={t('setup:master.infoTitle')}>
        <p>{t('setup:master.info1')}</p>
      </SetupInfo>
      <TopologyDiagram variant="master" />
      <StepError message={error} />
      {created ? (
        <p className="flex items-center gap-2 text-sm text-green-300" data-testid="master-created"><CheckCircleIcon className="h-5 w-5" /> {t('setup:master.created', { name: created.name })}</p>
      ) : (
        <>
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
          <HostPortWarning conflicts={hostConflicts} />
          <p className="text-xs text-content-muted">{t('setup:master.portsHint')}</p>
          <p className="text-xs text-content-muted">{t('setup:master.networkNote')}</p>
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={values.startNow} onChange={(e) => onChange({ startNow: e.target.checked })} className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
            <span className="text-sm text-content-secondary">{t('setup:master.startNow')}<span className="block text-xs text-content-muted">{t('setup:master.startNowHint')}</span></span>
          </label>
        </>
      )}
    </div>
  );
}
