// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-1 — the detail's read-only blocks: the failure, the issuance history, what the rate limits still allow. */
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { CertificateDetail, Quota } from '../../services/certManagerApi';
import { formatDateTime } from '../../utils/formatDate';

export function FailurePanel({ cert }: { cert: CertificateDetail }) {
  const { t } = useTranslation('certificates');
  if (!cert.lastError && cert.renewFailures === 0) return null;
  return (
    <div className="p-4 rounded-lg bg-red-500/10 border border-danger-border space-y-1" data-testid="cert-failure">
      <p className="flex items-center gap-2 text-danger font-medium"><ExclamationTriangleIcon className="h-5 w-5" />{t('detail.failing', { count: cert.renewFailures })}</p>
      {cert.lastError && <p className="text-sm text-red-200 [overflow-wrap:anywhere]">{cert.lastError}</p>}
      {cert.nextAttemptAt && <p className="text-xs text-content-muted">{t('detail.nextAttempt', { at: formatDateTime(cert.nextAttemptAt) })}</p>}
    </div>
  );
}

export function HistoryTable({ cert }: { cert: CertificateDetail }) {
  const { t } = useTranslation('certificates');
  if (!cert.history.length) return <p className="text-sm text-content-muted">{t('detail.noHistory')}</p>;
  return (
    <ul className="space-y-1 text-sm" data-testid="cert-history">
      {cert.history.map((h) => (
        <li key={h.createdAt} className="flex flex-wrap gap-2">
          <span className={h.ok ? 'text-green-400' : 'text-red-400'}>{h.ok ? t('detail.ok') : t('detail.failed')}</span>
          <span className="text-content-muted">{formatDateTime(h.createdAt)}</span>
          {h.error && <span className="text-danger [overflow-wrap:anywhere]">{h.error}</span>}
        </li>
      ))}
    </ul>
  );
}

function QuotaRow({ label, q }: { label: string; q: Quota }) {
  return <li className="flex justify-between gap-4"><span className="text-content-secondary">{label}</span><span className={q.left === 0 ? 'text-red-400' : 'text-content-primary'}>{q.left} / {q.limit}</span></li>;
}

export function RateLimits({ cert }: { cert: CertificateDetail }) {
  const { t } = useTranslation('certificates');
  const r = cert.rateLimit;
  return (
    <div className="space-y-2" data-testid="cert-rate-limit">
      <ul className="text-sm space-y-1">
        <QuotaRow label={t('detail.quotaDomainWeek', { domain: r.baseDomain })} q={r.domainWeek} />
        <QuotaRow label={t('detail.quotaFailedHour')} q={r.failedHour} />
        {r.consumerDay && <QuotaRow label={t('detail.quotaConsumerDay')} q={r.consumerDay} />}
      </ul>
      {r.blocked && <p className="text-xs text-yellow-300">{t('detail.blocked', { reason: r.blocked })}</p>}
    </div>
  );
}
