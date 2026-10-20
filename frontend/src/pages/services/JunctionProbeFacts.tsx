// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2-bis — what CD MEASURED on one junction (speaks TLS, chain valid for the name Traefik verifies, also
 * answers in clear, issuer / expiry, when). Facts only — the posture reads them. Lot E: shown INSIDE the junction's row
 * (BackendJunctionRow), no second list of the same junctions any more.
 */
import { useTranslation } from 'react-i18next';
import type { ServiceBackend } from '../../types/models';

const yesNo = (v: boolean | null | undefined) => (v === true ? 'yes' : v === false ? 'no' : 'unknown');
const FACT_CLS: Record<string, string> = { yes: 'badge-success', no: 'badge-warning', unknown: 'badge-neutral' };

function Fact({ label, value, good = true }: { label: string; value: boolean | null | undefined; good?: boolean }) {
  const { t } = useTranslation('services');
  const v = yesNo(value);
  const cls = v === 'unknown' ? FACT_CLS.unknown : (value === good ? FACT_CLS.yes : FACT_CLS.no);
  return <span className={`text-xs px-2 py-0.5 rounded ${cls}`}>{label} : {t(`tlsProbe.${v}`)}</span>;
}

export default function JunctionProbeFacts({ j }: { j: ServiceBackend }) {
  const { t } = useTranslation('services');
  const day = (iso: string) => new Date(iso).toLocaleString();
  return (
    <div className="space-y-1.5" data-testid="tls-probe-junction">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-content-muted">{j.tlsProbedAt ? t('tlsProbe.probedAt', { date: day(j.tlsProbedAt) }) : t('tlsProbe.never')}</span>
        {j.tlsProbedAt && <>
          <Fact label={t('tlsProbe.speaks')} value={j.tlsSpeaks} />
          {j.tlsSpeaks && <Fact label={t('tlsProbe.chainValid', { name: j.tlsProbeName ?? '' })} value={j.tlsChainValid} />}
          <Fact label={t('tlsProbe.clear')} value={j.tlsAnswersClear} good={false} />
        </>}
      </div>
      {j.tlsSpeaks && (j.tlsIssuer || j.tlsNotAfter) && (
        <p className="text-xs text-content-secondary">{t('tlsProbe.cert', { issuer: j.tlsIssuer ?? '—', date: j.tlsNotAfter ? new Date(j.tlsNotAfter).toLocaleDateString() : '—' })}{j.tlsVerifyError ? ` · ${j.tlsVerifyError}` : ''}</p>
      )}
      {j.tlsProbeError && <p className="text-xs text-warning">{t('tlsProbe.lastError', { error: j.tlsProbeError })}</p>}
    </div>
  );
}
