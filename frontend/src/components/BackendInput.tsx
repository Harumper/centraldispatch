import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowsRightLeftIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import BackendSelector from './BackendSelector';

/**
 * Backend input with two modes:
 *   - "selector": pick an existing managed Backend (default).
 *   - "quick":    type a raw IP / hostname for a one-off endpoint
 *                 (Proxmox host, iDRAC, IPMI, …). The API auto-creates a
 *                 Backend tagged auto-created behind the scenes.
 *
 * Exactly one of `backendId` or `host` is set at a time.
 */
export interface BackendInputValue {
  backendId: string | null;
  host: string;
}

interface BackendInputProps {
  value: BackendInputValue;
  onChange: (value: BackendInputValue) => void;
  disabled?: boolean;
}

export default function BackendInput({ value, onChange, disabled }: BackendInputProps) {
  const { t } = useTranslation('backends');
  const initialMode: 'selector' | 'quick' = value.host && !value.backendId ? 'quick' : 'selector';
  const [mode, setMode] = useState<'selector' | 'quick'>(initialMode);

  const toggleMode = () => {
    if (mode === 'selector') {
      setMode('quick');
      onChange({ backendId: null, host: value.host });
    } else {
      setMode('selector');
      onChange({ backendId: value.backendId, host: '' });
    }
  };

  const tooltip = mode === 'selector'
    ? t('input.switchToQuick', 'Switch to direct IP / hostname')
    : t('input.switchToSelector', 'Switch to a managed backend');

  return (
    <div className="flex items-center gap-2 min-w-0">
      <button
        type="button"
        onClick={toggleMode}
        disabled={disabled}
        title={tooltip}
        className="flex-shrink-0 p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg disabled:opacity-50"
        aria-label={tooltip}
      >
        {mode === 'selector'
          ? <ServerStackIcon className="h-4 w-4" />
          : <ArrowsRightLeftIcon className="h-4 w-4" />}
      </button>

      <div className="flex-1 min-w-0">
        {mode === 'selector' ? (
          <BackendSelector
            value={value.backendId}
            onChange={(backendId) => onChange({ backendId, host: '' })}
            disabled={disabled}
          />
        ) : (
          <input
            type="text"
            value={value.host}
            onChange={(e) => onChange({ backendId: null, host: e.target.value.trim() })}
            placeholder={t('input.hostPlaceholder', '10.0.20.5 or proxmox.lan')}
            disabled={disabled}
            className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 disabled:opacity-50"
          />
        )}
      </div>
    </div>
  );
}
