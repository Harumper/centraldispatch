// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ExclamationTriangleIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import SetupInfo, { StepError } from './SetupInfo';
import TopologyDiagram from '../../components/topology/TopologyDiagram';
import type { CreatedMaster, StartResult } from './setupTypes';
import { DNS_CREDENTIALS_PATH } from '../../lib/dnsCredentialsPaths';

interface Props {
  master: CreatedMaster | null;
  startResult: StartResult | null;
  error?: string | null;
  /** Completes the setup, then navigates (a plain link would bounce back here while setup is unfinished). */
  onGo: (target: string) => void;
}

const LATER: Array<{ key: string; to: string }> = [
  { key: 'laterNetwork', to: '/settings?tab=dns' },
  { key: 'laterDns', to: DNS_CREDENTIALS_PATH }, // lot 5: under Settings → Certificates
  { key: 'laterNotifications', to: '/notifications' },
  { key: 'laterWaf', to: '/containers/new' },
  { key: 'laterSnapshots', to: '/settings?tab=data' },
];

/** Recap, Master state, and what comes next: the first domain leads; deferred settings are linked. */
export default function StepDone({ master, startResult, error, onGo }: Props) {
  const { t } = useTranslation(['setup']);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 text-green-300"><CheckCircleIcon className="h-8 w-8" /><h3 className="text-lg font-semibold text-content-primary">{t('setup:done.title')}</h3></div>
      <StepError message={error} />
      <p className="text-sm text-content-secondary">{master ? t('setup:done.masterReady', { name: master.name }) : t('setup:done.noMaster')}</p>
      {master && startResult?.state === 'started' && <p className="text-sm text-green-300" data-testid="start-result">{t('setup:done.start.started')}</p>}
      {master && startResult?.state === 'failed' && (
        <p className="flex items-start gap-2 text-sm text-amber-300" data-testid="start-result"><ExclamationTriangleIcon className="h-5 w-5 shrink-0" /> {t('setup:done.start.failed', { message: startResult.message })}</p>
      )}
      {master && (!startResult || startResult.state === 'notRequested') && <p className="text-sm text-content-muted" data-testid="start-result">{t('setup:done.start.notRequested')}</p>}
      <SetupInfo title={t('setup:done.nextTitle')}>
        <p>{t('setup:done.next1')}</p>
        <p>{t('setup:done.next2')}</p>
      </SetupInfo>
      <SetupInfo title={t('setup:done.dispatchersTitle')}><p>{t('setup:done.dispatchersInfo')}</p></SetupInfo>
      <TopologyDiagram variant="dispatchers" />
      <div>
        <p className="text-sm text-content-secondary mb-2">{t('setup:done.laterTitle')}</p>
        <ul className="space-y-1">
          {LATER.map(({ key, to }) => (
            <li key={key}>
              <button type="button" onClick={() => onGo(to)} className="inline-flex items-center gap-1.5 text-sm text-primary-400 hover:text-primary-300">
                <ArrowTopRightOnSquareIcon className="h-4 w-4" /> {t(`setup:done.${key}`)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
