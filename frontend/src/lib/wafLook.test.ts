// SPDX-License-Identifier: AGPL-3.0-or-later
/** WAF cards in Domains' language: the level from the real state, and a non-redundant one-domain identity. */
import { describe, it, expect } from 'vitest';
import { sameIdentity, wafCardLevel } from './wafLook';

describe('wafLook', () => {
  it('the Dispatcher name repeating its domain is shown once; a different one is kept', () => {
    expect(sameIdentity('gamma-shop.com', 'gamma-shop.com')).toBe(true);
    expect(sameIdentity('betacorp', 'betacorp.com')).toBe(true);
    expect(sameIdentity('Gamma_SHOP', 'gamma-shop.com')).toBe(true);
    expect(sameIdentity('client_vip', 'osteopatheanimalier-nantes.fr')).toBe(false);
  });
  it('level: gray off, red degraded or unreadable, yellow not deployed or detection only, green running and blocking', () => {
    const block = [{ wafEnabled: true, wafMode: 'BLOCK' }];
    expect(wafCardLevel(false, undefined, block)).toBe('gray');
    expect(wafCardLevel(true, 'STOPPED', block)).toBe('red');
    expect(wafCardLevel(true, 'RUNNING', block, true)).toBe('red');
    expect(wafCardLevel(true, 'NOT_DEPLOYED', block)).toBe('yellow');
    expect(wafCardLevel(true, 'RUNNING', [{ wafEnabled: true, wafMode: 'DETECT' }])).toBe('yellow');
    expect(wafCardLevel(true, 'RUNNING', [...block, { wafEnabled: true, wafMode: 'DETECT' }])).toBe('green');
  });
});
