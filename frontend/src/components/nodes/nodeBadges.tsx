// SPDX-License-Identifier: AGPL-3.0-or-later
/** Small state badges shared by the canvas domain nodes (block + detail views). */
import { ShieldCheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/solid';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { CertMode, LocalCheckStatus, CertCheckStatus } from '../../types/models';
import { LOCAL_CHECK_STYLE, formatCheckedAt } from '../../lib/localCheck';
import { sslBadgeText, certDaysLeft } from '../../lib/nodeState';

export function SslBadge({ certificateType, certMode }: { certificateType: string; certMode?: CertMode | null }) {
  const { t } = useTranslation('canvas');
  const text = sslBadgeText(certificateType, certMode);
  if (!text) return certificateType === 'NONE' ? <span className="text-xs px-2 py-0.5 rounded bg-neutral-bg text-content-secondary">{t('node.noCert')}</span> : null;
  return (
    <span className="flex items-center text-xs px-2 py-0.5 rounded bg-success-bg text-success" title={certMode === 'HTTP_PER_HOST' ? t('node.certHttpTitle') : t('node.certDnsTitle')}>
      <ShieldCheckIcon className="h-3 w-3 mr-1" />{text}
    </span>
  );
}

/** S4 monitoring of an internally-resolved domain; nothing until the first scheduled check. */
export function LocalCheckNodeBadge({ localZone, status, checkedAt }: { localZone?: boolean; status?: LocalCheckStatus | null; checkedAt?: string | null }) {
  const { t } = useTranslation(['canvas', 'domains']);
  if (!localZone || !status) return null;
  const { className, icon: Icon } = LOCAL_CHECK_STYLE[status];
  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded', className)} title={`${t('canvas:node.lastCheck')}: ${formatCheckedAt(checkedAt)}`} data-testid="local-check">
      <Icon className="h-3 w-3" />{t(`domains:localCheck.${status}`)}
    </span>
  );
}

/** A domain without any route is inert: the Master emits nothing for it (it may even serve the default cert). */
export function NoRouteBadge({ routeCount }: { routeCount: number | undefined }) {
  const { t } = useTranslation('canvas');
  if (routeCount === undefined || routeCount > 0) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-warning-bg text-warning" title={t('node.noRouteTitle')} data-testid="no-route">
      <ExclamationTriangleIcon className="h-3 w-3" />{t('node.noRoute')}
    </span>
  );
}

/** Lot 4: what the scheduled sweep saw on :443 — nothing when OK or not yet probed. */
export function CertStateBadge({ status, notAfter, error }: { status?: CertCheckStatus | null; notAfter?: string | null; error?: string | null }) {
  const { t } = useTranslation('canvas');
  if (!status || status === 'OK') return null;
  const days = certDaysLeft(notAfter);
  const spec: Record<Exclude<CertCheckStatus, 'OK'>, { text: string; cls: string; title: string }> = {
    EXPIRING: { text: days !== null && days < 0 ? t('node.certExpired') : t('node.certExpiresIn', { days: days ?? '?' }), cls: 'bg-warning-bg text-warning', title: t('node.certExpiringTitle', { notAfter: notAfter ?? '—' }) },
    DEFAULT_CERT: { text: t('node.noCertificate'), cls: 'bg-danger-bg text-danger', title: t('node.defaultCertTitle') },
    STAGING: { text: t('node.stagingCert'), cls: 'bg-warning-bg text-warning', title: t('node.stagingCertTitle') },
    ERROR: { text: t('node.certCheckFailed'), cls: 'bg-neutral-bg text-neutral', title: error ?? t('node.tlsProbeFailed') },
    // Track 1 lot 3: the host did not answer — an outage, not a certificate problem.
    UNREACHABLE: { text: t('node.hostUnreachable'), cls: 'bg-neutral-bg text-neutral', title: error ?? t('node.hostUnreachableTitle') },
  };
  const { text, cls, title } = spec[status];
  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded', cls)} title={title} data-testid="cert-state">
      <ExclamationTriangleIcon className="h-3 w-3" />{text}
    </span>
  );
}
