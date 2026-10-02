// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { traefikApi } from '../../services/api';
import {
  CheckCircleIcon,
  XCircleIcon,
  XMarkIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:23000`;
/** Transient errors tolerated (EventSource retries by itself, the server replays the job) before the stream is declared lost. */
export const MAX_STREAM_ERRORS = 4;
/** Delay before re-opening a stream the browser closed for good (HTTP error, job evicted). */
export const REOPEN_DELAY_MS = 2_000;
export type ConnectionState = 'live' | 'reconnecting' | 'lost';

type StepName = 'pulling' | 'stopping' | 'removing' | 'deploying' | 'verifying' | 'complete' | 'error' | 'rollback';
type StepStatus = 'pending' | 'in_progress' | 'done' | 'error';

interface ProgressEvent {
  step: StepName;
  status: StepStatus;
  message: string;
  detail?: string;
}

interface StepState {
  name: StepName;
  label: string;
  status: StepStatus;
  message: string;
  detail?: string;
}

interface UpdateProgressModalProps {
  instanceId: string;
  instanceName: string;
  jobId: string;
  /** 'recreate' = same image, no pull (B4); labels adapt. */
  mode?: 'update' | 'recreate';
  onClose: () => void;
}

export default function UpdateProgressModal({ instanceId, instanceName, jobId, mode = 'update', onClose }: UpdateProgressModalProps) {
  const recreate = mode === 'recreate';
  const { t } = useTranslation(['containers', 'common']);
  const queryClient = useQueryClient();

  const stepDefinitions: { name: StepName; label: string }[] = [
    { name: 'pulling', label: recreate ? t('containers:updateProgress.imageKept') : t('containers:updateProgress.pulling') },
    { name: 'stopping', label: t('containers:updateProgress.stopping') },
    { name: 'removing', label: t('containers:updateProgress.removing') },
    { name: 'deploying', label: t('containers:updateProgress.deploying') },
    { name: 'verifying', label: t('containers:updateProgress.verifying') },
  ];

  const [steps, setSteps] = useState<StepState[]>(
    stepDefinitions.map(s => ({ ...s, status: 'pending', message: '' }))
  );
  const [finished, setFinished] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [rollbackMessage, setRollbackMessage] = useState('');
  const [alreadyUpToDate, setAlreadyUpToDate] = useState(false);
  // Connection: 'reconnecting' while EventSource retries (never a false alarm), 'lost' only after
  // MAX_STREAM_ERRORS without recovery — and even then the final instance state is checked.
  const [connection, setConnection] = useState<ConnectionState>('live');
  const connectionLost = connection === 'lost';
  const [finalCheck, setFinalCheck] = useState<'running' | 'not-running' | null>(null);
  // Refs, not closures: the native handlers below must read the CURRENT state (the old code read
  // a `finished` captured at connect time — always false — and flagged every normal server close).
  const finishedRef = useRef(false);
  const endedRef = useRef(false);
  const errorsRef = useRef(0);
  const reopenRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [autoCloseIn, setAutoCloseIn] = useState(-1);
  const eventSourceRef = useRef<EventSource | null>(null);
  const startTimeRef = useRef(Date.now());

  // Elapsed timer
  useEffect(() => {
    if (finished) return;
    const interval = setInterval(() => setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000)), 1000);
    return () => clearInterval(interval);
  }, [finished]);

  // Auto-close countdown after success. handleClose is read through a ref so
  // the effect depends on the countdown only: listing the (unmemoised, prop-
  // derived) callback would re-arm the 1 s timer on every parent render.
  const handleCloseRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (autoCloseIn <= 0) return;
    const timeout = setTimeout(() => {
      if (autoCloseIn === 1) { handleCloseRef.current(); return; }
      setAutoCloseIn(autoCloseIn - 1);
    }, 1000);
    return () => clearTimeout(timeout);
  }, [autoCloseIn]);

  /** Stream truly lost: ask the API how the instance ended up instead of leaving a doubt. */
  const verifyFinalState = async () => {
    try {
      const r = await traefikApi.getInstance(instanceId);
      const status = (r.data as { status?: string })?.status;
      setFinalCheck(status === 'RUNNING' ? 'running' : 'not-running');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    } catch { setFinalCheck(null); }
  };

  const connectSSE = () => {
    errorsRef.current = 0;
    endedRef.current = false;
    setConnection('live');
    const url = `${API_URL}/api/container-updates/update/${instanceId}/stream?jobId=${encodeURIComponent(jobId)}`;
    const es = new EventSource(url, { withCredentials: true });
    eventSourceRef.current = es;

    es.onopen = () => { errorsRef.current = 0; setConnection('live'); };
    es.onmessage = (event: MessageEvent) => {
      try {
        const data: ProgressEvent = JSON.parse(event.data);
        handleProgressEvent(data);
      } catch (e) {
        console.error('[UpdateModal] Failed to parse SSE event:', e);
      }
    };
    // Explicit end of stream from the server: the only legitimate close. Everything after it is noise.
    es.addEventListener('end', () => { endedRef.current = true; es.close(); });

    es.onerror = () => {
      if (endedRef.current || finishedRef.current) { es.close(); return; } // normal close after the job finished
      errorsRef.current += 1;
      if (errorsRef.current >= MAX_STREAM_ERRORS) {
        es.close();
        setConnection('lost');
        void verifyFinalState();
        return;
      }
      setConnection('reconnecting');
      if (es.readyState === EventSource.CLOSED) {
        // The browser gave up (HTTP error): re-open ourselves; the server replays the job's events.
        if (reopenRef.current) clearTimeout(reopenRef.current);
        reopenRef.current = setTimeout(connectSSE, REOPEN_DELAY_MS);
      }
      // readyState CONNECTING: EventSource is already retrying on its own.
    };
  };

  useEffect(() => {
    connectSSE();
    return () => { eventSourceRef.current?.close(); if (reopenRef.current) clearTimeout(reopenRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId, jobId]);

  const handleProgressEvent = (event: ProgressEvent) => {
    const { step, status, message } = event;

    if (step === 'complete') {
      finishedRef.current = true;
      setFinished(true);
      setConnection('live');
      setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
      if (message.toLowerCase().includes('up to date')) setAlreadyUpToDate(true);
      setAutoCloseIn(5);
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
      queryClient.invalidateQueries({ queryKey: ['container-update-logs'] });
      return;
    }

    if (step === 'error') {
      finishedRef.current = true;
      setFinished(true);
      setConnection('live');
      setHasError(true);
      setErrorMessage(message);
      setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
      return;
    }

    if (step === 'rollback') { setRollbackMessage(message); return; }

    setSteps(prev => prev.map(s => s.name === step ? { ...s, status, message, detail: event.detail } : s));
  };

  const handleClose = () => {
    eventSourceRef.current?.close();
    onClose();
  };
  handleCloseRef.current = handleClose;

  const handleRetryConnection = () => {
    eventSourceRef.current?.close();
    connectSSE();
  };

  const formatElapsed = (s: number): string => {
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
  };

  const getStatusText = (): string => {
    if (connectionLost && finalCheck === 'running') return t('containers:updateProgress.verifiedRunning');
    if (connectionLost) return t('containers:updateProgress.connectionLost');
    if (connection === 'reconnecting' && !finished) return t('containers:updateProgress.reconnecting');
    if (alreadyUpToDate) return t('containers:updateProgress.alreadyUpToDate');
    if (hasError) return t(recreate ? 'containers:updateProgress.recreateFailed' : 'containers:updateProgress.updateFailed');
    if (finished) return t(recreate ? 'containers:updateProgress.recreateComplete' : 'containers:updateProgress.updateComplete', { elapsed: formatElapsed(elapsed) });
    return t(recreate ? 'containers:updateProgress.recreating' : 'containers:updateProgress.updating', { elapsed: formatElapsed(elapsed) });
  };

  const getStatusColor = (): string => {
    if (connectionLost && finalCheck === 'running') return 'text-green-400';
    if (connectionLost || (connection === 'reconnecting' && !finished)) return 'text-amber-400';
    if (alreadyUpToDate) return 'text-blue-400';
    if (hasError) return 'text-red-400';
    if (finished) return 'text-green-400';
    return 'text-content-secondary';
  };

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50 p-4">
      <div className="bg-surface-primary rounded-xl w-full max-w-lg border border-border shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-lg font-semibold text-content-primary">{instanceName}</h2>
            <p className={`text-sm mt-0.5 ${getStatusColor()}`}>{getStatusText()}</p>
          </div>
          <button onClick={handleClose} aria-label={t('common:closeDialog')} className="text-content-secondary hover:text-content-primary transition-colors">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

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
            <div className="flex flex-col items-center gap-3 p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg" data-testid="connection-lost">
              {finalCheck === 'running' ? <CheckCircleIcon className="h-8 w-8 text-green-400" /> : <ExclamationTriangleIcon className="h-8 w-8 text-amber-400" />}
              <p className="text-content-primary font-medium">{t(finalCheck === 'running' ? 'containers:updateProgress.verifiedRunning' : finalCheck === 'not-running' ? 'containers:updateProgress.verifiedNotRunning' : 'containers:updateProgress.connectionLost')}</p>
              <p className="text-sm text-content-secondary text-center">{t(finalCheck ? 'containers:updateProgress.finalCheckDetail' : 'containers:updateProgress.connectionLostDetail')}</p>
              <button onClick={handleRetryConnection}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-content-primary rounded-lg text-sm transition-colors">
                {t('containers:updateProgress.retryConnection')}
              </button>
            </div>
          ) : (
            <>
              {connection === 'reconnecting' && !finished && (
                <p className="text-xs text-amber-300 flex items-center gap-1" role="status" data-testid="reconnecting"><ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />{t('containers:updateProgress.reconnectingDetail')}</p>
              )}
              {steps.map((step) => (
                <StepRow key={step.name} step={step} />
              ))}
            </>
          )}

          {rollbackMessage && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
              <p className="text-sm text-amber-400">{rollbackMessage}</p>
            </div>
          )}
          {hasError && errorMessage && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
              <p className="text-sm text-red-400">{errorMessage}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-border flex justify-end">
          <button onClick={handleClose}
            className="px-4 py-2 rounded-lg font-medium transition-colors bg-primary-600 hover:bg-primary-700 text-content-primary">
            {autoCloseIn > 0 ? t('containers:updateProgress.closeIn', { seconds: autoCloseIn }) : t('common:close')}
          </button>
        </div>
      </div>
    </div>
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
