// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-3a — the layer's reading of a domain: who holds the key, where TLS ends, a handover. */
import { describe, it, expect } from 'vitest';
import { certLayerMark } from './certLayer';

const le = { certificateType: 'LETSENCRYPT' };

describe('certLayerMark (lot UI-3a)', () => {
  it('ends at the Master: the key is CD\'s (central) in files mode, the Master\'s acme.json otherwise', () => {
    expect(certLayerMark({ ...le, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' }, 'CD_FILES')).toEqual({ terminates: 'MASTER', handoverTo: null, holder: 'CD', central: true });
    expect(certLayerMark({ ...le }, 'TRAEFIK_ACME')).toEqual({ terminates: 'MASTER', handoverTo: null, holder: 'MASTER_ACME', central: false });
  });
  it('ends at a Dispatcher: isolated → the Dispatcher holds it; central custody → CD', () => {
    expect(certLayerMark({ ...le, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'ISOLATED' }, 'CD_FILES')).toMatchObject({ terminates: 'DISPATCHER', holder: 'DISPATCHER', central: false });
    expect(certLayerMark({ ...le, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'CENTRAL' }, 'TRAEFIK_ACME')).toMatchObject({ holder: 'CD', central: true });
  });
  it('a handover (wish ≠ now) reads where TLS ends NOW, and the wish', () => {
    expect(certLayerMark({ ...le, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' }, 'CD_FILES')).toEqual({ terminates: 'MASTER', handoverTo: 'DISPATCHER', holder: 'CD', central: true });
  });
  it('no Let\'s Encrypt certificate → nothing to read', () => {
    expect(certLayerMark({ certificateType: 'NONE' }, 'CD_FILES')).toBeNull();
  });
});
