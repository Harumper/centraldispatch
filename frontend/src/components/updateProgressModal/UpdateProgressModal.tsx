import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircleIcon,
  XCircleIcon,
  XMarkIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:23000`;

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
  const [connectionLost, setConnectionLost] = useState(false);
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

  const connectSSE = () => {
    setConnectionLost(false);
    const url = `${API_URL}/api/container-updates/update/${instanceId}/stream?jobId=${encodeURIComponent(jobId)}`;
    const es = new EventSource(url, { withCredentials: true });
    eventSourceRef.current = es;

    es.onmessage = (event: MessageEvent) => {
      try {
        const data: ProgressEvent = JSON.parse(event.data);
        handleProgressEvent(data);
      } catch (e) {
        console.error('[UpdateModal] Failed to parse SSE event:', e);
      }
    };

    es.onerror = () => {
      es.close();
      if (!finished) setConnectionLost(true);
    };
  };

  useEffect(() => {
    connectSSE();
    return () => { eventSourceRef.current?.close(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId, jobId]);

  const handleProgressEvent = (event: ProgressEvent) => {
    const { step, status, message } = event;

    if (step === 'complete') {
      setFinished(true);
      setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
      if (message.toLowerCase().includes('up to date')) setAlreadyUpToDate(true);
      setAutoCloseIn(5);
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
      queryClient.invalidateQueries({ queryKey: ['container-update-logs'] });
      return;
    }

    if (step === 'error') {
      setFinished(true);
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
    if (connectionLost) return t('containers:updateProgress.connectionLost');
    if (alreadyUpToDate) return t('containers:updateProgress.alreadyUpToDate');
    if (hasError) return t(recreate ? 'containers:updateProgress.recreateFailed' : 'containers:updateProgress.updateFailed');
    if (finished) return t(recreate ? 'containers:updateProgress.recreateComplete' : 'containers:updateProgress.updateComplete', { elapsed: formatElapsed(elapsed) });
    return t(recreate ? 'containers:updateProgress.recreating' : 'containers:updateProgress.updating', { elapsed: formatElapsed(elapsed) });
  };

  const getStatusColor = (): string => {
    if (connectionLost) return 'text-amber-400';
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
            <div className="flex flex-col items-center gap-3 p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg">
              <ExclamationTriangleIcon className="h-8 w-8 text-amber-400" />
              <p className="text-content-primary font-medium">{t('containers:updateProgress.connectionLost')}</p>
              <p className="text-sm text-content-secondary text-center">{t('containers:updateProgress.connectionLostDetail')}</p>
              <button onClick={handleRetryConnection}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-content-primary rounded-lg text-sm transition-colors">
                {t('containers:updateProgress.retryConnection')}
              </button>
            </div>
          ) : (
            <>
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
