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
}

const MODES: Array<{ value: CertMode; Icon: typeof GlobeAltIcon; color: string }> = [
  { value: 'DNS_WILDCARD', Icon: GlobeAltIcon, color: 'text-green-400' },
  { value: 'HTTP_PER_HOST', Icon: ServerStackIcon, color: 'text-blue-400' },
];

export default function CertModeSelector({ value, onChange, locked = false, warnings = [], certCount, idPrefix = 'cert-mode' }: Props) {
  const { t } = useTranslation(['domains']);
  return (
    <fieldset className="space-y-3">
      <legend className="block text-sm text-content-secondary mb-1">{t('domains:certMode.label')}</legend>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {MODES.map(({ value: mode, Icon, color }) => {
          const disabled = locked && mode === 'HTTP_PER_HOST';
          const checked = value === mode;
          return (
            <label key={mode} className={`p-4 rounded-lg border-2 transition-colors ${disabled ? 'opacity-50 cursor-not-allowed border-border-secondary' : 'cursor-pointer'} ${checked ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary hover:border-primary-500/50'}`}>
              <input type="radio" name={`${idPrefix}`} id={`${idPrefix}-${mode}`} value={mode} checked={checked} disabled={disabled}
                onChange={() => onChange(mode)} className="sr-only" aria-label={t(`domains:certMode.${mode}.name`)} />
              <div className="flex items-center mb-1">
                <Icon className={`h-5 w-5 mr-2 ${color}`} />
                <span className="text-content-primary font-medium">{t(`domains:certMode.${mode}.name`)}</span>
                {mode === 'DNS_WILDCARD' && <span className="ml-2 text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300">{t('domains:certMode.recommended')}</span>}
              </div>
              <p className="text-xs text-content-secondary">{t(`domains:certMode.${mode}.desc`)}</p>
            </label>
          );
        })}
      </div>
      {locked && <p role="note" className="text-xs text-amber-300">{t('domains:certMode.locked')}</p>}
      {warnings.map(w => (
        <div key={w} role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/40 text-amber-200 text-xs">
          <ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0 text-amber-400" />
          <span>{t(`domains:certMode.warnings.${w}`, { count: certCount ?? 0 })}</span>
        </div>
      ))}
    </fieldset>
  );
}
