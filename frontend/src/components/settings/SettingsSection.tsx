// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId, type ReactNode } from 'react';

/**
 * Settings socle — THE section of a settings page (from the TLS home's TlsAxisA `Section`): one title level, an
 * optional help line, actions on the right, ONE card colour (no card in a card in a card). Sections stack in a page.
 */
export default function SettingsSection({ title, help, actions, testId, children }: {
  title: ReactNode; help?: ReactNode; actions?: ReactNode; testId?: string; children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-xl border border-border bg-surface-tertiary/30 p-6 space-y-4" data-testid={testId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold text-content-primary" data-settings-heading>{title}</h2>
          {help && <p className="mt-1 text-sm text-content-secondary">{help}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** The page's stack of sections. */
export function SettingsStack({ children }: { children: ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}
