// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/24/outline';
import Gate from './Gate';

export interface DangerAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** In flight: disabled, and `pendingLabel` (if given) replaces the label. */
  pending?: boolean;
  pendingLabel?: string;
  /** Hidden (not just disabled) without this permission — UX only, the API stays the authority. */
  permission?: string;
}

export interface DangerZoneProps {
  /** Defaults to « Danger zone » (common:dangerZone) — the single wording everywhere. */
  title?: string;
  /** What the action does, one line. */
  heading: string;
  /** Its consequence / why it is blocked — under the heading. */
  description?: ReactNode;
  action: DangerAction;
  /** Extra content under the row (e.g. what blocks the deletion, each item a link). */
  children?: ReactNode;
}

/**
 * THE danger zone of every detail page — rendered at the bottom of the page through DetailLayout's
 * `dangerZone` slot, never inside a tab. Presentational: the page keeps its confirm (useConfirm +
 * deletionMessage) and its mutation; this only says what the action does and offers the button.
 */
export default function DangerZone({ title, heading, description, action, children }: DangerZoneProps) {
  const { t } = useTranslation('common');
  const button = (
    <button type="button" onClick={action.onClick} disabled={action.disabled || action.pending} data-testid="danger-zone-action"
      className="shrink-0 flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
      <TrashIcon className="h-4 w-4" /> {action.pending && action.pendingLabel ? action.pendingLabel : action.label}
    </button>
  );
  return (
    <section className="bg-surface-secondary rounded-xl border border-danger-border p-6" data-testid="danger-zone" aria-label={title ?? t('dangerZone')}>
      <div className="flex items-center gap-2 mb-4">
        <ExclamationTriangleIcon className="h-5 w-5 text-danger" />
        <h2 className="text-danger font-medium">{title ?? t('dangerZone')}</h2>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-content-primary">{heading}</p>
          {description && <div className="text-xs text-content-muted mt-0.5 space-y-0.5">{description}</div>}
        </div>
        {action.permission ? <Gate permission={action.permission}>{button}</Gate> : button}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}
