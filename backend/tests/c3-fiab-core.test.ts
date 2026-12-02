// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C3-fiab, decision 1 (JS): where a domain's TLS ends and who holds its key are ADMIN decisions —
 * an operator (scoped or not) is refused with the reason; an admin passes; an unchanged value (a
 * re-save of the form) is never refused.
 */
import { describe, it, expect, jest } from '@jest/globals';

let role = 'ADMIN';
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ accessFor: async () => ({ role, status: 'ACTIVE', scoped: role !== 'ADMIN' }) }));
const { terminationChangeRefusal } = await import('../src/middleware/terminationGuard.js');

const req = { session: { user: { id: 'u' } } } as never;
const previous = { tlsTermination: 'MASTER', dispatcherCustody: 'ISOLATED' };

describe('lot C3 — termination and custody are admin decisions', () => {
  it('an operator changing either field → refused, with the reason', async () => {
    role = 'OPERATOR';
    expect(await terminationChangeRefusal(req, previous, { tlsTermination: 'DISPATCHER' })).toMatch(/Only an administrator/);
    expect(await terminationChangeRefusal(req, previous, { dispatcherCustody: 'CENTRAL' })).toMatch(/Only an administrator/);
  });
  it('the same values (a re-save), or no such field → never refused, whoever saves', async () => {
    role = 'OPERATOR';
    expect(await terminationChangeRefusal(req, previous, { tlsTermination: 'MASTER', dispatcherCustody: 'ISOLATED' })).toBeNull();
    expect(await terminationChangeRefusal(req, previous, {})).toBeNull();
  });
  it('an admin passes', async () => {
    role = 'ADMIN';
    expect(await terminationChangeRefusal(req, previous, { tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL' })).toBeNull();
  });
});
