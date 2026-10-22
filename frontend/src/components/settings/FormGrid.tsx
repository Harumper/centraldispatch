// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';

/** Settings socle — the label / control grid (TerminationSection's): labels on the left from `sm`, stacked below. */
export default function FormGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-x-6 gap-y-5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">{children}</div>;
}

/** One row of a FormGrid (SetupInfo's `Field`: a real `htmlFor`), its help and its error under the control. */
export function FormRow({ id, label, hint, error, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div className="contents">
      <label htmlFor={id} className="text-sm font-medium text-content-secondary sm:pt-2">{label}</label>
      <div className="min-w-0 space-y-1.5">
        {children}
        {hint && <p className="text-xs text-content-muted">{hint}</p>}
        {error && <p role="alert" className="text-xs text-danger" data-testid={`${id}-error`}>{error}</p>}
      </div>
    </div>
  );
}
