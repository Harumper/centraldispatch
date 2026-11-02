// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot R3 — the DNS-01 cert broker is gone: the REAL delegation module, loaded through the ee registry with delegation
 * ON, registers no certBroker hook (so brokerAvailable() = false — the core edition's behaviour: no BROKER_RESOLVER, no
 * broker env, no Dispatcher identity) and exposes no broker route nor background; its RBAC (grants, gate, client views)
 * is still there. Nothing of the forbidden chain was edited: the core only reads the (unregistered) hook.
 */
import { describe, it, expect } from '@jest/globals';
import { existsSync } from 'node:fs';

process.env.DELEGATION_ENABLED = 'true';
const { loadEeModule, certBrokerHooks, delegationHooks } = await import('../../src/eeRegistry.js');
const { brokerAvailable, usesBroker } = await import('../../src/services/traefik/dispatcherTls/termination.js');

describe('lot R3 — the cert broker is removed', () => {
  it('the delegation module loads (RBAC intact) but registers no broker hook, route nor background', async () => {
    const mod = await loadEeModule('delegation');
    expect(mod).not.toBeNull();
    expect(delegationHooks()).toMatchObject({ gate: expect.any(Function), grantedInstances: expect.any(Function) }); // the RBAC
    expect(certBrokerHooks()).toBeNull();
    expect([mod!.publicRoutes, mod!.startBackground, (mod as Record<string, unknown>).certBroker]).toEqual([undefined, undefined, undefined]);
  });

  it('brokerAvailable() = false, so no domain uses the broker (DNS_WILDCARD + ISOLATED included)', () => {
    expect(brokerAvailable()).toBe(false);
    expect(usesBroker({ dispatcherCustody: 'ISOLATED', certMode: 'DNS_WILDCARD' } as never)).toBe(false);
  });

  it('its code is gone', () => {
    expect(existsSync(new URL('../../src/ee/delegation/certBroker', import.meta.url))).toBe(false);
  });
});
