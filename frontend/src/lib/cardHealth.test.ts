// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { domainCardHealth, instanceCardHealth, healthClasses, instanceStatusBadgeClass } from './cardHealth';

const domain = (over: Partial<Parameters<typeof domainCardHealth>[0]> = {}) => ({
  syncStatus: 'OK',
  traefik: { id: 't1' },
  _count: { routes: 2 },
  dynHost: null,
  ...over,
});

describe('domainCardHealth', () => {
  it('SYNC_FAILED → red', () => {
    expect(domainCardHealth(domain({ syncStatus: 'SYNC_FAILED' }))).toEqual({ level: 'red', reasons: ['sync_failed'] });
  });

  it('routes but no instance assigned → red', () => {
    expect(domainCardHealth(domain({ traefik: null }))).toEqual({ level: 'red', reasons: ['unassigned'] });
  });

  it('red wins over a DynHost error and lists every critical reason', () => {
    const h = domainCardHealth(domain({ syncStatus: 'SYNC_FAILED', traefik: null, dynHost: { enabled: true, lastError: 'boom' } }));
    expect(h.level).toBe('red');
    expect(h.reasons).toEqual(['sync_failed', 'unassigned']);
  });

  it('DynHost enabled with lastError → yellow', () => {
    expect(domainCardHealth(domain({ dynHost: { enabled: true, lastError: 'OVH 403' } }))).toEqual({ level: 'yellow', reasons: ['dynhost_error'] });
  });

  it('DynHost error on a DISABLED DynHost is ignored', () => {
    expect(domainCardHealth(domain({ dynHost: { enabled: false, lastError: 'stale' } })).level).toBe('green');
  });

  it('no routes → gray, even when unassigned (nothing to serve)', () => {
    expect(domainCardHealth(domain({ _count: { routes: 0 }, traefik: null }))).toEqual({ level: 'gray', reasons: ['no_routes'] });
  });

  it('routes + instance + sync OK → green', () => {
    expect(domainCardHealth(domain())).toEqual({ level: 'green', reasons: [] });
  });

  it('falls back to routes[] and traefikId when _count / traefik are absent', () => {
    expect(domainCardHealth({ syncStatus: 'OK', traefikId: 't1', routes: [{}] }).level).toBe('green');
    expect(domainCardHealth({ syncStatus: 'OK', traefikId: null, routes: [{}] }).level).toBe('red');
  });
});

describe('instanceCardHealth', () => {
  it('ERROR → red', () => {
    expect(instanceCardHealth({ status: 'ERROR' })).toEqual({ level: 'red', reasons: ['instance_error'] });
  });

  it('PENDING and STOPPED → gray (intended states, never red)', () => {
    expect(instanceCardHealth({ status: 'PENDING' })).toEqual({ level: 'gray', reasons: ['not_deployed'] });
    expect(instanceCardHealth({ status: 'STOPPED', configDirty: true })).toEqual({ level: 'gray', reasons: ['stopped'] });
  });

  it('RUNNING with configDirty → yellow', () => {
    expect(instanceCardHealth({ status: 'RUNNING', configDirty: true })).toEqual({ level: 'yellow', reasons: ['config_dirty'] });
  });

  it('RUNNING clean → green', () => {
    expect(instanceCardHealth({ status: 'RUNNING', configDirty: false })).toEqual({ level: 'green', reasons: [] });
  });
});

describe('rendering helpers', () => {
  it('every level yields a left stripe and a matching dot', () => {
    const STRIPE = { red: '!border-l-danger', yellow: '!border-l-warning', green: '!border-l-success', gray: '!border-l-border-secondary' } as const; // status tokens; gray = the neutral surface line
    for (const level of ['red', 'yellow', 'green', 'gray'] as const) {
      const c = healthClasses(level);
      expect(c.borderColor).toContain('border-l-4');
      expect(c.borderColor).toContain(STRIPE[level]);
      expect(c.statusDot).toBe(level);
    }
  });

  it('only red and yellow tint the icon', () => {
    expect(healthClasses('red').iconColor).toBe('text-danger');
    expect(healthClasses('yellow').iconBg).toBe('bg-warning-bg');
    expect(healthClasses('green').iconColor).toBeUndefined();
    expect(healthClasses('gray').iconBg).toBeUndefined();
  });

  it('status badge: RUNNING green, ERROR red, PENDING/STOPPED gray', () => {
    expect(instanceStatusBadgeClass('RUNNING')).toContain('success');
    expect(instanceStatusBadgeClass('ERROR')).toContain('danger');
    expect(instanceStatusBadgeClass('PENDING')).toContain('neutral');
    expect(instanceStatusBadgeClass('STOPPED')).toContain('neutral');
  });
});
