// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { isAcmeEmitter } from './acmeEmitter';

describe('isAcmeEmitter (front mirror of the backend gate)', () => {
  it('master always, internal dispatcher never', () => {
    expect(isAcmeEmitter({ role: 'MASTER', parentId: null })).toBe(true);
    expect(isAcmeEmitter({ role: 'DISPATCHER', parentId: 'm', entryPoints: [{ routingMode: 'HTTPS', certResolver: 'letsencrypt' }] })).toBe(false);
  });
  it('standalone dispatcher only with an HTTPS entrypoint bound to a resolver', () => {
    expect(isAcmeEmitter({ role: 'DISPATCHER', parentId: null, entryPoints: [{ routingMode: 'HTTPS', certResolver: 'letsencrypt' }] })).toBe(true);
    expect(isAcmeEmitter({ role: 'DISPATCHER', parentId: null, entryPoints: [{ routingMode: 'HTTPS', certResolver: null }] })).toBe(false);
    expect(isAcmeEmitter({ role: 'DISPATCHER', parentId: null })).toBe(false);
  });
});
