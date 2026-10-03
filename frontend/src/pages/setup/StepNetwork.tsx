// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import SetupInfo, { Field, StepError } from './SetupInfo';
import { INPUT_CLASS, type StepProps } from './setupTypes';

/** Network & hub: the three settings a fresh install always ends up needing (Settings → DNS later). */
export default function StepNetwork({ values, onChange, error }: StepProps<'network'>) {
  const { t } = useTranslation(['setup']);
  return (
    <div className="space-y-5">
      <SetupInfo title={t('setup:network.infoTitle')}>
        <p>{t('setup:network.info1')}</p>
        <p>{t('setup:network.info2')}</p>
      </SetupInfo>
      <StepError message={error} />
      <Field id="setup-scrape-host" label={t('setup:network.scrapeHost')} hint={t('setup:network.scrapeHostHint')}>
        <input id="setup-scrape-host" type="text" placeholder="192.168.1.10" value={values.metricsScrapeHost} onChange={(e) => onChange({ metricsScrapeHost: e.target.value })} className={INPUT_CLASS} />
      </Field>
      <Field id="setup-lan-ip" label={t('setup:network.lanIp')} hint={t('setup:network.lanIpHint')}>
        <input id="setup-lan-ip" type="text" placeholder="192.168.1.10" value={values.localDnsTargetIp} onChange={(e) => onChange({ localDnsTargetIp: e.target.value })} className={INPUT_CLASS} />
      </Field>
      <Field id="setup-lan-ranges" label={t('setup:network.lanRanges')} hint={t('setup:network.lanRangesHint')}>
        <textarea id="setup-lan-ranges" rows={2} placeholder="10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16" value={values.lanRanges} onChange={(e) => onChange({ lanRanges: e.target.value })} className={`${INPUT_CLASS} font-mono text-sm`} />
      </Field>
    </div>
  );
}
