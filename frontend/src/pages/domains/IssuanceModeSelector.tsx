// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How a DNS_WILDCARD domain gets its certificate — said, no longer chosen: the Master issues it through the hub credential
 * (DNS delegation, CNAME needed). Masquage « Émission directe » (lot A): the direct-issuance choice (the domain's own DNS
 * credential) is no longer offered; the issuance engine is untouched (a later, gated lot). A domain that still carries
 * its own credential is SAID so, read only — never shown as « hub » while it is not. The form's value is never changed here.
 * Hidden for HTTP_PER_HOST (no DNS credential) and for internally-resolved domains (hub forced).
 */
import { useTranslation } from 'react-i18next';
import type { CertMode } from '../../types/models';

interface Props {
  certMode: CertMode;
  locked?: boolean;
  /** '' = hub delegation; otherwise the domain's own credential id (legacy direct issuance, read only). */
  value: string;
  /** The TLS home's form: the same card, aligned with its neighbours. */
  compact?: boolean;
}

export default function IssuanceModeSelector({ certMode, locked = false, value, compact = false }: Props) {
  const { t } = useTranslation(['domains']);
  if (certMode === 'HTTP_PER_HOST') return <p className="text-xs text-content-muted" data-testid="issuance-hidden">{t('domains:issuance.notForPerHost')}</p>;
  if (locked) return <p className="text-xs text-content-muted" data-testid="issuance-hidden">{t('domains:issuance.lockedInternal')}</p>;
  const legacyDirect = value.trim() !== '';
  return (
    <div className={`space-y-1 ${compact ? 'max-w-prose' : ''}`} data-testid="issuance-selector" data-mode={legacyDirect ? 'direct' : 'hub'}>
      <p className="text-sm text-content-secondary">{t('domains:issuance.label')}</p>
      <div className="p-3 rounded-lg border border-border-secondary bg-surface-tertiary/50">
        <span className="block text-content-primary font-medium">{t(legacyDirect ? 'domains:issuance.direct.name' : 'domains:issuance.hub.name')}</span>
        {!legacyDirect && <span className="block text-xs text-content-muted">{t('domains:issuance.hub.desc')}</span>}
      </div>
    </div>
  );
}
