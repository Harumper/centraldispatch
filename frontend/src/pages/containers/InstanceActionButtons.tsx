// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { PlayIcon, StopIcon, CogIcon, ArrowUpCircleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';

interface Props {
  instance: TraefikInstance;
  running: boolean;
  pending: { stop: boolean; start: boolean; deploy: boolean; autoUpdate: boolean };
  onStop: () => void;
  onStart: () => void;
  onDeploy: () => void;
  onUpdate: () => void;
  onRecreate: () => void;
  onToggleAutoUpdate: () => void;
}

/** Header action row of the instance page — presentational only (Q3), the parent owns the mutations. */
export default function InstanceActionButtons({ instance, running, pending, onStop, onStart, onDeploy, onUpdate, onRecreate, onToggleAutoUpdate }: Props) {
  const { t } = useTranslation(['containers']);
  return (
      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <button onClick={() => onStop()} disabled={pending.stop}
            className="flex items-center gap-2 px-4 py-2 bg-danger-bg text-danger rounded-lg hover:bg-danger-border disabled:opacity-50 transition-colors">
            <StopIcon className={`h-4 w-4 ${pending.stop ? 'animate-pulse' : ''}`} />
            {pending.stop ? t('containers:actions.stopping') : t('containers:stop')}
          </button>
        ) : instance.status === 'STOPPED' ? (
          <button onClick={() => onStart()} disabled={pending.start}
            className="flex items-center gap-2 px-4 py-2 bg-success-bg text-success rounded-lg hover:bg-success-border disabled:opacity-50 transition-colors">
            <PlayIcon className={`h-4 w-4 ${pending.start ? 'animate-pulse' : ''}`} />
            {pending.start ? t('containers:actions.starting') : t('containers:start')}
          </button>
        ) : null}
        <button onClick={() => onDeploy()} disabled={pending.deploy} title={t('containers:deployHint')}
          className="flex items-center gap-2 px-4 py-2 bg-cat-purple-badge text-cat-purple-accent rounded-lg hover:bg-cat-purple-hover disabled:opacity-50 transition-colors">
          <CogIcon className={`h-4 w-4 ${pending.deploy ? 'animate-spin' : ''}`} /> {t('containers:deploy')}
        </button>
        <button onClick={onUpdate} disabled={instance.status === 'PENDING'} title={t('containers:updateHint')}
          className="flex items-center gap-2 px-4 py-2 bg-info-bg text-info rounded-lg hover:bg-info-border disabled:opacity-50 transition-colors">
          <ArrowUpCircleIcon className="h-4 w-4" /> {t('containers:update')}
        </button>
        <button onClick={onRecreate} disabled={instance.status === 'PENDING'} title={t('containers:recreateHint')}
          className="flex items-center gap-2 px-4 py-2 badge-warning rounded-lg hover:bg-warning-border disabled:opacity-50 transition-colors">
          <ArrowPathIcon className="h-4 w-4" /> {t('containers:recreate')}
        </button>
        <button onClick={() => onToggleAutoUpdate()} disabled={pending.autoUpdate}
          title={t('containers:actions.autoUpdateTitle')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg disabled:opacity-50 transition-colors ${instance.autoUpdate ? 'bg-primary-500/20 text-link-hover hover:bg-primary-500/30' : 'bg-surface-tertiary text-content-secondary hover:bg-surface-tertiary/70'}`}>
          <ArrowPathIcon className="h-4 w-4" /> {instance.autoUpdate ? t('containers:actions.autoUpdateOn') : t('containers:actions.autoUpdateOff')}
        </button>
      </div>
  );
}
