// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — isAcmeEmitter: the ONE predicate gating both certResolver emission
 * (staticConfigGenerator) and OVH_* env injection (composeGenerator).
 */
import { describe, it, expect } from '@jest/globals';
import { isAcmeEmitter } from '../src/services/traefik/acmeEmitter.js';

describe('isAcmeEmitter', () => {
  it('MASTER (no parent) → emits', () => {
    expect(isAcmeEmitter({ role: 'MASTER', parentId: null, entryPoints: [] })).toBe(true);
  });

  it('internal dispatcher (DISPATCHER + parent) → NEVER emits, even with HTTPS+certResolver', () => {
    expect(isAcmeEmitter({
      role: 'DISPATCHER', parentId: 'm1',
      entryPoints: [{ routingMode: 'HTTPS', certResolver: 'letsencrypt' }],
    })).toBe(false);
  });

  it('standalone dispatcher (no parent) with HTTPS entry point bound to a certResolver → emits', () => {
    expect(isAcmeEmitter({
      role: 'DISPATCHER', parentId: null,
      entryPoints: [{ routingMode: 'HTTPS', certResolver: 'letsencrypt' }],
    })).toBe(true);
  });

  it('standalone dispatcher with HTTPS entry point but NO certResolver → does not emit', () => {
    expect(isAcmeEmitter({
      role: 'DISPATCHER', parentId: null,
      entryPoints: [{ routingMode: 'HTTPS', certResolver: null }],
    })).toBe(false);
  });

  it('standalone dispatcher with only HTTP entry points → does not emit', () => {
    expect(isAcmeEmitter({
      role: 'DISPATCHER', parentId: null,
      entryPoints: [{ routingMode: 'HTTP', certResolver: null }],
    })).toBe(false);
  });

  it('missing entryPoints is tolerated (Master still emits)', () => {
    expect(isAcmeEmitter({ role: 'MASTER', parentId: null })).toBe(true);
  });
});
