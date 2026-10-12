// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-3b — the issuance path: who issues, how, and the node where TLS ends (the lock). */
import { describe, it, expect } from 'vitest';
import { issuancePath } from './issuancePath';

const instances = [{ id: 'm', parentId: null }, { id: 'd', parentId: 'm' }];
const onDispatcher = { id: 'x', certificateType: 'LETSENCRYPT', traefikId: 'd' };

describe('issuancePath (lot UI-3b)', () => {
  it('ends at the Master, files mode: cd-certs issues (the inventory\'s challenge), the key lands on the MASTER node', () => {
    expect(issuancePath({ ...onDispatcher, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' }, instances, { masterTlsSource: 'CD_FILES', challenge: 'DNS01' }))
      .toEqual({ kind: 'central', challenge: 'DNS01', terminatingNodeId: 'traefik-m', fromCertManager: true });
  });
  it('an isolated Dispatcher: the Dispatcher node, no key on the line; HTTP-01 from the domain\'s mode when no inventory row', () => {
    expect(issuancePath({ ...onDispatcher, certMode: 'HTTP_PER_HOST', tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'ISOLATED' }, instances, { masterTlsSource: 'CD_FILES' }))
      .toEqual({ kind: 'isolated', challenge: 'HTTP01', terminatingNodeId: 'traefik-d', fromCertManager: true });
  });
  it('the Master on Traefik\'s own ACME: Traefik issues, cd-certs is not on the path', () => {
    expect(issuancePath({ ...onDispatcher }, instances, { masterTlsSource: 'TRAEFIK_ACME' })).toMatchObject({ kind: 'traefikAcme', terminatingNodeId: 'traefik-m', fromCertManager: false });
  });
  it('a handover: the path goes where TLS ends NOW (still the Master)', () => {
    expect(issuancePath({ ...onDispatcher, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' }, instances, { masterTlsSource: 'CD_FILES' })?.terminatingNodeId).toBe('traefik-m');
  });
  it('a domain served by the Master itself; no Let\'s Encrypt certificate → no path', () => {
    expect(issuancePath({ id: 'y', certificateType: 'LETSENCRYPT', traefikId: 'm' }, instances, { masterTlsSource: 'CD_FILES' })?.terminatingNodeId).toBe('traefik-m');
    expect(issuancePath({ id: 'z', certificateType: 'NONE', traefikId: 'd' }, instances, { masterTlsSource: 'CD_FILES' })).toBeNull();
  });
});
