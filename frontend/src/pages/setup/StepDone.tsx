// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import SetupInfo from './SetupInfo';

interface Props {
  masterName: string | null;
  skipped: { network: boolean; acme: boolean };
  /** Completes the setup, then navigates (a plain link would bounce back here while setup is unfinished). */
  onGo: (target: string) => void;
}

/** Recap + what comes next. Every deferred item links to where it is configured. */
export default function StepDone({ masterName, skipped, onGo }: Props) {
  const { t } = useTranslation(['setup']);
  const later: Array<{ key: string; to: string }> = [
    ...(skipped.network ? [{ key: 'laterNetwork', to: '/settings?tab=dns' }] : []),
    ...(skipped.acme ? [{ key: 'laterAcme', to: '/settings?tab=certificates' }] : []),
    { key: 'laterDns', to: '/ovh' },
    { key: 'laterNotifications', to: '/notifications' },
    { key: 'laterWaf', to: '/waf' },
    { key: 'laterSnapshots', to: '/settings?tab=data' },
  ];
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 text-green-300"><CheckCircleIcon className="h-8 w-8" /><h3 className="text-lg font-semibold text-content-primary">{t('setup:done.title')}</h3></div>
      <p className="text-sm text-content-secondary">{masterName ? t('setup:done.masterCreated', { name: masterName }) : t('setup:done.noMaster')}</p>
      <SetupInfo title={t('setup:done.nextTitle')}>
        <p>{t('setup:done.next1')}</p>
        <p>{t('setup:done.next2')}</p>
      </SetupInfo>
      <div>
        <p className="text-sm text-content-secondary mb-2">{t('setup:done.laterTitle')}</p>
        <ul className="space-y-1">
          {later.map(({ key, to }) => (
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
