// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A4 — per-domain ACME mode: DNS-01 wildcard (default, recommended) or HTTP-01 per host.
 * Shared by the domain Certificate tab and the creation wizard. `locked` greys HTTP-01 with
 * the reason (internally-resolved domain); `warnings` come from lib/certMode.
 */
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, GlobeAltIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import type { CertMode } from '../../types/models';
import type { CertModeWarning } from '../../lib/certMode';

interface Props {
  value: CertMode;
  onChange: (mode: CertMode) => void;
  /** HTTP-01 unavailable (local suffix / Technitium zone): option disabled, reason shown. */
  locked?: boolean;
  warnings?: CertModeWarning[];
  /** Certificates HTTP-01 would request (shown in the rate-limit warning). */
  certCount?: number;
  idPrefix?: string;
  /** The TLS home's form: one-line cards (the full descriptions folded under « Learn more »). */
  compact?: boolean;
}

const MODES: Array<{ value: CertMode; Icon: typeof GlobeAltIcon; color: string }> = [
  { value: 'DNS_WILDCARD', Icon: GlobeAltIcon, color: 'text-success' },
  { value: 'HTTP_PER_HOST', Icon: ServerStackIcon, color: 'text-blue-400' },
];

export default function CertModeSelector({ value, onChange, locked = false, warnings = [], certCount, idPrefix = 'cert-mode', compact = false }: Props) {
  const { t } = useTranslation(['domains']);
  return (
    <fieldset className="space-y-3">
      <legend className="block text-sm text-content-secondary mb-1">{t('domains:certMode.label')}</legend>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {MODES.map(({ value: mode, Icon, color }) => {
          const disabled = locked && mode === 'HTTP_PER_HOST';
          const checked = value === mode;
          return (
            <label key={mode} title={compact ? t(`domains:certMode.${mode}.desc`) : undefined} className={`${compact ? 'p-3 border' : 'p-4 border-2'} rounded-lg transition-colors ${disabled ? 'opacity-50 cursor-not-allowed border-border-secondary' : 'cursor-pointer'} ${checked ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary hover:border-primary-500/50'}`}>
              <input type="radio" name={`${idPrefix}`} id={`${idPrefix}-${mode}`} value={mode} checked={checked} disabled={disabled}
                onChange={() => onChange(mode)} className="sr-only" aria-label={t(`domains:certMode.${mode}.name`)} />
              <div className="flex items-center mb-1">
                <Icon className={`h-5 w-5 mr-2 ${color}`} />
                <span className="text-content-primary font-medium">{t(`domains:certMode.${mode}.name`)}</span>
                {mode === 'DNS_WILDCARD' && <span className="ml-2 text-xs px-2 py-0.5 rounded badge-success">{t('domains:certMode.recommended')}</span>}
              </div>
              <p className={`text-xs text-content-secondary ${compact ? 'truncate' : ''}`}>{t(`domains:certMode.${mode}.desc`)}</p>
            </label>
          );
        })}
      </div>
      {compact && (
        <details className="text-xs text-content-secondary" data-testid={`${idPrefix}-more`}>
          <summary className="cursor-pointer text-link hover:text-link-hover">{t('domains:certMode.learnMore')}</summary>
          <dl className="mt-1 space-y-1">{MODES.map(({ value: mode }) => <div key={mode}><dt className="font-medium text-content-primary">{t(`domains:certMode.${mode}.name`)}</dt><dd>{t(`domains:certMode.${mode}.desc`)}</dd></div>)}</dl>
        </details>
      )}
      {locked && <p role="note" className="text-xs text-warning">{t('domains:certMode.locked')}</p>}
      {warnings.map(w => (
        <div key={w} role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-warning-bg border border-warning-border text-warning text-xs">
          <ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0 text-warning" />
          <span>{t(`domains:certMode.warnings.${w}`, { count: certCount ?? 0 })}</span>
        </div>
      ))}
    </fieldset>
  );
}
