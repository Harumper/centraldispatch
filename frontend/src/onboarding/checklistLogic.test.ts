// SPDX-License-Identifier: AGPL-3.0-or-later
/** T4 — first-steps items derived from what exists (no per-item state). */
import { describe, it, expect } from 'vitest';
import { checklistItems, checklistProgress, shouldShowChecklist } from './checklistLogic';

const done = (f: Parameters<typeof checklistItems>[0]) => Object.fromEntries(checklistItems(f).map((i) => [i.id, i.done]));

describe('checklistItems', () => {
  it('fresh install: only the admin is done; links point at the real actions', () => {
    const items = checklistItems({ instances: [], domainCount: 0, serviceCount: 0 });
    expect(done({ instances: [], domainCount: 0, serviceCount: 0 })).toEqual({ admin: true, master: false, masterStarted: false, domain: false, service: false });
    expect(Object.fromEntries(items.map((i) => [i.id, i.to]))).toEqual({ admin: null, master: '/containers/new', masterStarted: '/containers', domain: '/domains/new', service: '/services/new' });
  });
  it('each item ticks from reality: Master created (PENDING) → started (RUNNING), then domain, then service', () => {
    expect(done({ instances: [{ id: 'm1', role: 'MASTER', status: 'PENDING' }], domainCount: 0, serviceCount: 0 })).toMatchObject({ master: true, masterStarted: false });
    const running = { instances: [{ id: 'm1', role: 'MASTER', status: 'RUNNING' }], domainCount: 1, serviceCount: 0 };
    expect(done(running)).toMatchObject({ master: true, masterStarted: true, domain: true, service: false });
    expect(checklistItems(running).find((i) => i.id === 'masterStarted')!.to).toBe('/containers/m1');
    expect(done({ ...running, serviceCount: 2 }).service).toBe(true);
  });
  it('a dispatcher alone does not count as the Master', () => {
    expect(done({ instances: [{ id: 'd', role: 'DISPATCHER', status: 'RUNNING' }], domainCount: 0, serviceCount: 0 })).toMatchObject({ master: false, masterStarted: false });
  });
});

describe('progress and visibility', () => {
  const all = checklistItems({ instances: [{ id: 'm', role: 'MASTER', status: 'RUNNING' }], domainCount: 3, serviceCount: 5 });
  const some = checklistItems({ instances: [], domainCount: 0, serviceCount: 0 });
  it('x/n and completion', () => {
    expect(checklistProgress(some)).toEqual({ done: 1, total: 5, complete: false });
    expect(checklistProgress(all)).toEqual({ done: 5, total: 5, complete: true });
  });
  it('admin with things left and not hidden → shown; complete (existing install), hidden, or not admin → not shown', () => {
    expect(shouldShowChecklist({ role: 'ADMIN', hidden: false, items: some })).toBe(true);
    expect(shouldShowChecklist({ role: 'ADMIN', hidden: false, items: all })).toBe(false);
    expect(shouldShowChecklist({ role: 'ADMIN', hidden: true, items: some })).toBe(false);
    expect(shouldShowChecklist({ role: 'VIEWER', hidden: false, items: some })).toBe(false);
  });
});
