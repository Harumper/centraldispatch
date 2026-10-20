// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';

/** Lot E — a titled section of a service tab (title, help, an optional action on the right): the parts no longer run together. */
export default function TabSection({ title, help, action, testId, children }: { title: ReactNode; help?: string; action?: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <section className="space-y-3" data-testid={testId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-content-primary">{title}</h3>
          {help && <p className="text-xs text-content-muted mt-0.5">{help}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
