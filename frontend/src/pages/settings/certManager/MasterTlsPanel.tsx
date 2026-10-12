// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — the Master's TLS source: who issues what it serves (Traefik's own ACME, or CentralDispatch's
 * certificates in files), the preflight, and the switch both ways — refused with the CLI's own reason
 * (Let's Encrypt staging where production is expected, perimeter uncovered, cert-manager silent, Master
 * HA on), confirmed explicitly, then a job the API runs, followed to its end. Reserved to an
 * administrator: any other role reads it and is told so.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldExclamationIcon } from '@heroicons/react/24/outline';
import { masterTlsApi } from '../../../services/api';
import type { SwitchRefusal } from '../../../services/certManagerApi';
import { useAuthStore } from '../../../stores/authStore';
import { useCertJob } from '../../certificates/useCertJob';
import JobStatus from '../../certificates/JobStatus';
import PreflightView from './PreflightView';
import SwitchConfirm from './SwitchConfirm';
import AcmeImportPanel from './AcmeImportPanel';

function Refused({ r }: { r: SwitchRefusal }) {
  const { t } = useTranslation('certificates');
  return <p className="text-sm text-red-300 break-words" role="alert" data-testid="switch-refused">{t('jobs.refused', { reason: r.refused })}</p>;
}

export default function MasterTlsPanel() {
  const { t } = useTranslation('certificates');
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const { data } = useQuery({ queryKey: ['cert-master'], queryFn: masterTlsApi.status, refetchInterval: 15_000 });
  const [confirming, setConfirming] = useState(false);
  const job = useCertJob();
  if (!data) return null;
  const direction = data.masterTlsSource === 'CD_FILES' ? 'disable' : 'enable';
  const refusal = data[direction];
  const steps = (job.job?.result as { steps?: string[] } | undefined)?.steps;
  return (
    <section className="mt-6 pt-6 border-t border-border space-y-4" data-testid="master-tls">
      <div>
        <h3 className="text-base font-semibold text-content-primary">{t('master.title')}</h3>
        <p className="text-sm text-content-secondary" data-testid="master-source">{t(`master.source.${data.masterTlsSource}`)}</p>
      </div>
      {direction === 'enable' && <PreflightView p={data.preflight} />}
      {!isAdmin && (
        <p className="flex items-center gap-2 text-sm text-yellow-300" data-testid="master-admin-only">
          <ShieldExclamationIcon className="h-4 w-4 flex-shrink-0" />{t('master.adminOnly')}
        </p>
      )}
      {isAdmin && (
        <div className="space-y-3">
          {refusal && refusal.code !== 'ALREADY' && <Refused r={refusal} />}
          {!confirming && (
            <button type="button" disabled={!!refusal || job.busy} onClick={() => setConfirming(true)} data-testid={`master-${direction}`}
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50 disabled:cursor-not-allowed">
              {t(`master.${direction}.action`)}
            </button>
          )}
          {confirming && (
            <SwitchConfirm direction={direction} onCancel={() => setConfirming(false)}
              onConfirm={() => { setConfirming(false); job.start(direction === 'enable' ? masterTlsApi.enable : masterTlsApi.disable); }} />
          )}
          <JobStatus job={job.job ?? data.lastJob ?? undefined} refusal={job.refusal} />
          {steps && steps.length > 0 && <ul className="text-xs text-content-muted space-y-0.5 [overflow-wrap:anywhere]" data-testid="switch-steps">{steps.map((s) => <li key={s}>{s}</li>)}</ul>}
          <AcmeImportPanel />
        </div>
      )}
    </section>
  );
}
