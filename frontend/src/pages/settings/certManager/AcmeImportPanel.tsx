// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — import the Masters' acme*.json WITHOUT re-issuance: a dry run first (what would be
 * imported, what is skipped and why), then the import itself — a job the API runs, its counts shown.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { masterTlsApi } from '../../../services/api';
import type { ImportSummary } from '../../../services/certManagerApi';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useCertJob } from '../../certificates/useCertJob';
import JobStatus from '../../certificates/JobStatus';

const btn = 'px-3 py-2 text-sm rounded-lg disabled:opacity-50 disabled:cursor-not-allowed';

function Counts({ r }: { r: ImportSummary }) {
  const { t } = useTranslation('certificates');
  return (
    <div className="text-sm space-y-1" data-testid={r.applied ? 'import-result' : 'import-preview'}>
      <p className="text-content-primary">{t(r.applied ? 'import.imported' : 'import.wouldImport', { count: r.imported.length })} · {t('import.skipped', { count: r.skipped.length })}</p>
      {r.files.length === 0 && <p className="text-xs text-content-muted">{t('import.noFile')}</p>}
      {r.skipped.slice(0, 5).map((s) => <p key={s.what} className="text-xs text-content-muted [overflow-wrap:anywhere]">{s.what} — {s.reason}</p>)}
      {r.inRenewalWindow.length > 0 && <p className="text-xs text-yellow-300">{t('import.inRenewalWindow', { count: r.inRenewalWindow.length })}</p>}
      {r.directoryMismatch && <p className="text-xs text-red-300 break-words">{r.directoryMismatch}</p>}
    </div>
  );
}

export default function AcmeImportPanel() {
  const { t } = useTranslation('certificates');
  const [confirming, setConfirming] = useState(false);
  const preview = useMutation({ mutationFn: masterTlsApi.importPreview });
  const job = useCertJob();
  const result = job.job?.status === 'DONE' ? (job.job.result as ImportSummary | undefined) : undefined;
  return (
    <div className="space-y-3" data-testid="acme-import">
      <h4 className="text-sm font-medium text-content-secondary">{t('import.title')}</h4>
      <p className="text-xs text-content-muted">{t('import.help')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`${btn} bg-surface-tertiary text-content-primary`} disabled={preview.isPending} onClick={() => preview.mutate()}>{t('import.preview')}</button>
        {preview.data && !preview.data.directoryMismatch && preview.data.imported.length > 0 && !confirming && (
          <button type="button" className={`${btn} bg-primary-600 hover:bg-primary-700 text-white`} disabled={job.busy} onClick={() => setConfirming(true)}>{t('import.run', { count: preview.data.imported.length })}</button>
        )}
      </div>
      {preview.isError && <p className="text-xs text-red-300" role="alert">{getApiErrorMessage(preview.error, t('import.previewFailed'))}</p>}
      {preview.data && !result && <Counts r={preview.data} />}
      {confirming && (
        <div role="dialog" aria-label={t('import.confirmTitle')} className="p-3 rounded-lg bg-surface-tertiary border border-border flex flex-wrap items-center gap-3" data-testid="confirm-import">
          <span className="text-sm text-content-secondary flex-1">{t('import.confirmText')}</span>
          <button type="button" className={`${btn} bg-primary-600 hover:bg-primary-700 text-white`} onClick={() => { setConfirming(false); job.start(masterTlsApi.importAcme); }}>{t('import.confirm')}</button>
          <button type="button" className={`${btn} bg-surface-secondary text-content-primary`} onClick={() => setConfirming(false)}>{t('master.cancel')}</button>
        </div>
      )}
      <JobStatus job={job.job} refusal={job.refusal} />
      {result && <Counts r={result} />}
    </div>
  );
}
