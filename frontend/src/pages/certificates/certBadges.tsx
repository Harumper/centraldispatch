// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — the badges of a certificate, shared by the inventory and the detail:
 *  - expiry: the canvas' CertStateBadge (expiring / expired / staging) + the date;
 *  - state, cran (a « handover » pill when the wish and where TLS ends now differ);
 *  - KEY LOCATION, readable without a click: held by CentralDispatch (encrypted) or by the consumer.
 */
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { KeyIcon, ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import { CertStateBadge } from '../../components/nodes/nodeBadges';
import type { ManagedCertificate, CertState } from '../../services/certManagerApi';
import type { Redundant } from '../../lib/certRedundancy';
import { formatDateTime } from '../../utils/formatDate';
import { ownerLabel } from './ownerLabel';

const STATE_CLS: Record<CertState, string> = {
  EXPIRED: 'badge-danger', FAILING: 'badge-danger', RENEWING: 'badge-info',
  EXPIRING: 'bg-yellow-500/20 text-yellow-300', VALID: 'badge-success',
};

export function ExpiryBadge({ cert }: { cert: ManagedCertificate }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="text-content-secondary whitespace-nowrap">{formatDateTime(cert.notAfter)}</span>
      {cert.daysLeft < 30 && <CertStateBadge status="EXPIRING" notAfter={cert.notAfter} />}
      {cert.staging && <CertStateBadge status="STAGING" notAfter={cert.notAfter} />}
    </span>
  );
}

export function StateBadge({ state }: { state: CertState }) {
  const { t } = useTranslation('certificates');
  return <span className={clsx('text-xs px-2 py-1 rounded whitespace-nowrap', STATE_CLS[state])} data-testid="cert-state-badge">{t(`state.${state}`)}</span>;
}

/**
 * THE state of a row wherever it shows: a FAILING row that is redundant and covered (lib/certRedundancy) reads
 * « redundant · covered by <wildcard> » in a calm tone, its tooltip saying the proof (exact fingerprint, or the domain's
 * live check) and its raw state; anything else is its real state (StateBadge).
 */
export function CertStateCell({ cert, redundant }: { cert: ManagedCertificate; redundant?: Redundant | null }) {
  const { t } = useTranslation('certificates');
  if (!redundant) return <StateBadge state={cert.state} />;
  const cover = redundant.covering.names.find((n) => n.startsWith('*.')) ?? redundant.covering.names.join(', ');
  const title = [t(`redundant.proof.${redundant.proof}`, { cover }), t('redundant.raw', { state: t(`state.${cert.state}`), error: cert.lastError ?? '—' })].join(' — ');
  return (
    <span className="text-xs px-2 py-1 rounded whitespace-nowrap badge-neutral" title={title} data-testid="cert-state-badge" data-redundant={redundant.proof}>
      {t('redundant.label', { cover })}
    </span>
  );
}

export function CranBadge({ cert }: { cert: ManagedCertificate }) {
  const { t } = useTranslation('certificates');
  const { kind, wish, active, handover } = cert.cran;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="text-xs px-2 py-1 rounded bg-surface-tertiary text-content-secondary whitespace-nowrap">{kind ? t(`cran.${kind}`) : t('cran.unknown')}</span>
      {handover && (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded badge-info whitespace-nowrap" data-testid="cran-handover" title={t('cran.handoverTitle', { wish: t(`cran.${wish}`), active: t(`cran.${active}`) })}>
          <ArrowsRightLeftIcon className="h-3 w-3" />{t('cran.handover', { wish: t(`cran.${wish}`) })}
        </span>
      )}
    </span>
  );
}

/** The key's location — the first thing to read (principle of docs/design/ha-certs-ui.md). */
export function KeyLocation({ cert }: { cert: ManagedCertificate }) {
  const { t } = useTranslation('certificates');
  const central = cert.custody === 'CENTRAL';
  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs px-2 py-1 rounded whitespace-nowrap', central ? 'bg-primary-500/20 text-link-hover' : 'bg-purple-500/20 text-purple-300')} data-testid="key-location">
      <KeyIcon className="h-3 w-3" />{central ? t('key.central') : t('key.isolated', { owner: ownerLabel(cert, t) })}
    </span>
  );
}
