// SPDX-License-Identifier: AGPL-3.0-or-later
/** A row of mutually exclusive buttons (radio semantics): the click SELECTS — the caller decides when to apply. */
interface Option<T extends string> { value: T; label: string; title?: string }
interface Props<T extends string> { options: readonly Option<T>[]; value: T; onChange: (v: T) => void; label: string; disabled?: boolean; testId?: string }

export default function SegmentedControl<T extends string>({ options, value, onChange, label, disabled, testId }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} className={`inline-flex rounded-lg border border-border-secondary overflow-hidden ${disabled ? 'opacity-50' : ''}`}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} disabled={disabled} data-value={o.value} title={o.title}
          onClick={() => onChange(o.value)}
          className={`px-2.5 py-1 text-xs transition-colors border-r border-border-secondary last:border-r-0 disabled:cursor-not-allowed ${o.value === value ? 'bg-primary-600 text-white' : 'bg-surface-tertiary text-content-secondary hover:text-content-primary'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
