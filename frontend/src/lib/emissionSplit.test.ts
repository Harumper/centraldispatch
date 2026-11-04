// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot IA-4a — the issuance split (C1), pure. Lot D3: hub or HTTP-01 only — no « direct issuance », no « no hub » advice. */
import { describe, it, expect } from 'vitest';
import { emissionSplit } from './emissionSplit';

const d = (o: Record<string, unknown> = {}) => ({ certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', ...o });

describe('emissionSplit', () => {
  it('hub (DNS-01) · HTTP-01; a domain without TLS counts nowhere; a stale acmeCredentialId on a row changes nothing', () => {
    expect(emissionSplit([d(), d(), d({ acmeCredentialId: 'c1' }), d({ certMode: 'HTTP_PER_HOST' }), d({ certificateType: 'NONE' })])).toEqual({ hub: 3, http: 1 });
  });
});
