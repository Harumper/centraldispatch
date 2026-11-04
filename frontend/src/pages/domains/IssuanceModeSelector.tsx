// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How a DNS_WILDCARD domain gets its certificate — said, never chosen: the Master issues it through the hub credential
 * (DNS delegation, CNAME needed). Lot D3: « direct issuance » (a domain's own DNS credential) is removed — engine and
 * column included — so there is nothing else to say. Hidden for HTTP_PER_HOST (no DNS credential) and for
 * internally-resolved domains (hub forced).
 */
import { useTranslation } from 'react-i18next';
import type { CertMode } from '../../types/models';

interface Props {
  certMode: CertMode;
  locked?: boolean;
  /** The TLS home's form: the same card, aligned with its neighbours. */
  compact?: boolean;
}

export default function IssuanceModeSelector({ certMode, locked = false, compact = false }: Props) {
  const { t } = useTranslation(['domains']);
  if (certMode === 'HTTP_PER_HOST') return <p className="text-xs text-content-muted" data-testid="issuance-hidden">{t('domains:issuance.notForPerHost')}</p>;
  if (locked) return <p className="text-xs text-content-muted" data-testid="issuance-hidden">{t('domains:issuance.lockedInternal')}</p>;
  return (
    <div className={`space-y-1 ${compact ? 'max-w-prose' : ''}`} data-testid="issuance-selector" data-mode="hub">
      <p className="text-sm text-content-secondary">{t('domains:issuance.label')}</p>
      <div className="p-3 rounded-lg border border-border-secondary bg-surface-tertiary/50">
        <span className="block text-content-primary font-medium">{t('domains:issuance.hub.name')}</span>
        <span className="block text-xs text-content-muted">{t('domains:issuance.hub.desc')}</span>
      </div>
    </div>
  );
}
