// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * First-steps checklist, derived from reality (no per-item state): each item is done when the
 * thing exists. Pure and unit-tested, like the tour logic.
 */
export interface ChecklistFacts {
  /** Instances as listed by the API (role + status are enough). */
  instances: ReadonlyArray<{ id: string; role: string; status?: string }>;
  domainCount: number;
  serviceCount: number;
}

export type ChecklistItemId = 'admin' | 'master' | 'masterStarted' | 'domain' | 'service';
export interface ChecklistItem { id: ChecklistItemId; done: boolean; to: string | null }

export function checklistItems(f: ChecklistFacts): ChecklistItem[] {
  const master = f.instances.find((i) => i.role === 'MASTER');
  return [
    { id: 'admin', done: true, to: null }, // signed in as an admin: true by construction
    { id: 'master', done: !!master, to: '/containers/new' },
    { id: 'masterStarted', done: master?.status === 'RUNNING', to: master ? `/containers/${master.id}` : '/containers' },
    { id: 'domain', done: f.domainCount > 0, to: '/domains/new' },
    { id: 'service', done: f.serviceCount > 0, to: '/services/new' },
  ];
}

export function checklistProgress(items: readonly ChecklistItem[]): { done: number; total: number; complete: boolean } {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, complete: done === items.length };
}

/** Shown to an admin who has not hidden it, while something is left to do (an install with everything done never sees it). */
export function shouldShowChecklist(f: { role: string | undefined; hidden: boolean; items: readonly ChecklistItem[] }): boolean {
  return f.role === 'ADMIN' && !f.hidden && !checklistProgress(f.items).complete;
}
