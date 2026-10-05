// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@heroicons/react/24/outline';

interface StepperProps {
  /** Step labels, in order. */
  steps: string[];
  /** Zero-based index of the active step. */
  current: number;
  /** Optional: jump back to an already reached step (never forward). */
  onSelect?: (index: number) => void;
}

/**
 * Numbered step indicator for multi-step forms: completed / active / upcoming.
 * Presentation only — the owner decides what "current" means and validates.
 */
export default function Stepper({ steps, current, onSelect }: StepperProps) {
  const { t } = useTranslation('common');
  return (
    <ol className="flex items-center gap-2 mb-6" aria-label={t('steps')}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const reachable = !!onSelect && i < current;
        return (
          <li key={label} className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => reachable && onSelect?.(i)}
              disabled={!reachable}
              aria-current={active ? 'step' : undefined}
              className={`flex items-center gap-2 text-sm uppercase tracking-wider font-semibold transition-colors ${
                active ? 'text-primary-400' : done ? 'text-content-primary hover:text-primary-300' : 'text-content-muted'
              } ${reachable ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                active ? 'bg-primary-500/20 text-primary-400' : done ? 'bg-green-500/20 text-green-300' : 'bg-surface-tertiary text-content-muted'
              }`}>
                {done ? <CheckIcon className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="truncate">{label}</span>
            </button>
            {i < steps.length - 1 && <span className={`h-px w-8 ${done ? 'bg-green-500/40' : 'bg-border'}`} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
