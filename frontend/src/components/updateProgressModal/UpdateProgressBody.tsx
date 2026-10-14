// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Presentational body of the update/recreate modal (Q3): the up-to-date notice, the
 * connection-lost panel, the step list and the rollback/error boxes. NO SSE logic here —
 * the modal keeps the stream, reconnection and refs ("Connection lost" fix untouched).
 */
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, XCircleIcon, ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { StepState } from './UpdateProgressModal';

interface Props {
  alreadyUpToDate: boolean;
  connectionLost: boolean;
  finalCheck: 'running' | 'not-running' | null;
  reconnecting: boolean;
  steps: StepState[];
  rollbackMessage: string | null;
  errorMessage: string | null;
  onRetryConnection: () => void;
}

export default function UpdateProgressBody({ alreadyUpToDate, connectionLost, finalCheck, reconnecting, steps, rollbackMessage, errorMessage, onRetryConnection }: Props) {
  const { t } = useTranslation(['containers', 'common']);
  return (
    <>
        {/* Content */}
        <div className="p-5 space-y-3">
          {alreadyUpToDate ? (
            <div className="flex items-center gap-3 p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg">
              <CheckCircleIcon className="h-8 w-8 text-blue-400 flex-shrink-0" />
              <div>
                <p className="text-content-primary font-medium">{t('containers:updateProgress.noUpdateNeeded')}</p>
                <p className="text-sm text-content-secondary mt-0.5">{t('containers:updateProgress.latestVersion')}</p>
              </div>
            </div>
          ) : connectionLost ? (
            <div className="flex flex-col items-center gap-3 p-4 bg-amber-500/10 border border-warning-border rounded-lg" data-testid="connection-lost">
              {finalCheck === 'running' ? <CheckCircleIcon className="h-8 w-8 text-green-400" /> : <ExclamationTriangleIcon className="h-8 w-8 text-amber-400" />}
              <p className="text-content-primary font-medium">{t(finalCheck === 'running' ? 'containers:updateProgress.verifiedRunning' : finalCheck === 'not-running' ? 'containers:updateProgress.verifiedNotRunning' : 'containers:updateProgress.connectionLost')}</p>
              <p className="text-sm text-content-secondary text-center">{t(finalCheck ? 'containers:updateProgress.finalCheckDetail' : 'containers:updateProgress.connectionLostDetail')}</p>
              <button onClick={onRetryConnection}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-content-primary rounded-lg text-sm transition-colors">
                {t('containers:updateProgress.retryConnection')}
              </button>
            </div>
          ) : (
            <>
              {reconnecting && (
                <p className="text-xs text-warning flex items-center gap-1" role="status" data-testid="reconnecting"><ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />{t('containers:updateProgress.reconnectingDetail')}</p>
              )}
              {steps.map((step) => (
                <StepRow key={step.name} step={step} />
              ))}
            </>
          )}

          {rollbackMessage && (
            <div className="p-3 bg-amber-500/10 border border-warning-border rounded-lg">
              <p className="text-sm text-amber-400">{rollbackMessage}</p>
            </div>
          )}
          {errorMessage && (
            <div className="p-3 bg-red-500/10 border border-danger-border rounded-lg">
              <p className="text-sm text-red-400">{errorMessage}</p>
            </div>
          )}
        </div>

    </>
  );
}

function StepRow({ step }: { step: StepState }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex-shrink-0">
        {step.status === 'done' ? <CheckCircleIcon className="h-5 w-5 text-green-400" /> :
         step.status === 'error' ? <XCircleIcon className="h-5 w-5 text-red-400" /> :
         step.status === 'in_progress' ? <ArrowPathIcon className="h-5 w-5 text-primary-400 animate-spin" /> :
         <div className="h-5 w-5 rounded-full border-2 border-border-secondary" />}
      </div>
      <div className="flex-1 min-w-0">
        <span className={`text-sm font-medium ${
          step.status === 'done' ? 'text-green-400' :
          step.status === 'error' ? 'text-red-400' :
          step.status === 'in_progress' ? 'text-content-primary' : 'text-content-muted'
        }`}>{step.label}</span>
        {step.detail && step.status === 'in_progress' && (
          <p className="text-xs text-content-muted font-mono truncate mt-0.5">{step.detail}</p>
        )}
      </div>
    </div>
  );
}
