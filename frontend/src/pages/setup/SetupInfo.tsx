// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

/** Short explanatory card: the wizard teaches the model as it goes, a few lines per step. */
export default function SetupInfo({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="rounded-lg border border-primary-500/30 bg-primary-500/10 px-4 py-3 text-sm text-content-secondary space-y-1">
      <p className="flex items-center gap-2 font-medium text-primary-300"><InformationCircleIcon className="h-4 w-4 shrink-0" /> {title}</p>
      <div className="space-y-1 leading-relaxed">{children}</div>
    </aside>
  );
}

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-content-secondary mb-1">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-content-muted">{hint}</p>}
    </div>
  );
}

export function StepError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">{message}</p>;
}
