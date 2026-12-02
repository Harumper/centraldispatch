// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME / EXP02-EMITTER — pure orchestration of the DNS-01 issuance.
 * B2: an order can carry MULTIPLE authorizations (wildcard + apex) → several TXT
 * values. The OVH port exposes createChallengeTxt + cleanup (value-tracked, targeted).
 * Asserts: order prepareOrder → cleanup(orphans) → createTxt(ALL) → poll(ALL) →
 * finalize → cleanup; cleanup runs at start AND in `finally` (success and failure);
 * poll waits until ALL values visible; the all-NS intersection helper.
 */
import { describe, it, expect, jest } from '@jest/globals';
import { issueWildcard, valuesOnAllNameservers, type OvhTxtPort, type AcmePort, type PropagationProbe } from '../src/services/acme/wildcardIssuer.js';

const TXT = ['keyauth-wildcard', 'keyauth-apex']; // 2 authorizations (wildcard + apex)

function harness(overrides: {
  finalize?: () => Promise<{ certificate: string; privateKey: string }>;
  resolve?: () => Promise<string[]>;
} = {}) {
  const calls: string[] = [];
  const ovh: OvhTxtPort = {
    createChallengeTxt: jest.fn(async (values: string[]) => { calls.push(`createTxt(${values.join(',')})`); return { ids: [42, 43] }; }),
    cleanup: jest.fn(async () => { calls.push('cleanup'); }),
  };
  const acme: AcmePort = {
    prepareOrder: jest.fn(async () => { calls.push('prepareOrder'); return { dnsTxtValues: TXT }; }),
    finalizeOrder: jest.fn(overrides.finalize ?? (async () => { calls.push('finalize'); return { certificate: 'CERT', privateKey: 'KEY' }; })),
  };
  const probe: PropagationProbe = {
    resolveChallengeTxt: jest.fn(overrides.resolve ?? (async () => { calls.push('poll'); return TXT; })),
  };
  return { calls, ovh, acme, probe };
}

describe('issueWildcard — dual-TXT DNS-01 order + value-tracked cleanup', () => {
  it('happy path: prepareOrder → cleanup → createTxt(both) → poll → finalize → cleanup', async () => {
    const h = harness();
    const res = await issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 1000, pollIntervalMs: 1 });
    expect(res).toEqual({ certificate: 'CERT', privateKey: 'KEY' });
    expect(h.calls).toEqual(['prepareOrder', 'cleanup', `createTxt(${TXT.join(',')})`, 'poll', 'finalize', 'cleanup']);
    expect(h.ovh.createChallengeTxt).toHaveBeenCalledWith(TXT); // BOTH values published
    expect(h.ovh.cleanup).toHaveBeenCalledTimes(2);             // drain orphans at start + this run in finally
  });

  it('crash-safety: a cleanup runs BEFORE createTxt (drain prior orphans)', async () => {
    const h = harness();
    await issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe });
    expect(h.calls.indexOf('cleanup')).toBeLessThan(h.calls.indexOf(`createTxt(${TXT.join(',')})`));
  });

  it('cleanup on FAILURE: finalize throws → rejects, cleanup still runs in finally', async () => {
    const h = harness({ finalize: async () => { throw new Error('acme validation failed'); } });
    await expect(
      issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 1000, pollIntervalMs: 1 })
    ).rejects.toThrow('acme validation failed');
    expect(h.calls[h.calls.length - 1]).toBe('cleanup'); // finally ran
    expect(h.ovh.cleanup).toHaveBeenCalledTimes(2);
  });

  it('poll waits for ALL: only 1 of 2 propagated → timeout, no validation, cleanup still runs', async () => {
    const h = harness({ resolve: async () => [TXT[0]] }); // apex TXT never appears
    await expect(
      issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 0, pollIntervalMs: 1 })
    ).rejects.toThrow(/not propagated within/);
    expect(h.acme.finalizeOrder).not.toHaveBeenCalled();
    expect(h.ovh.cleanup).toHaveBeenCalledTimes(2);
  });

  it('all-NS intersection: a value counts only if present on EVERY authoritative NS', () => {
    expect(valuesOnAllNameservers([['a', 'b'], ['a', 'b']])).toEqual(['a', 'b']);
    expect(valuesOnAllNameservers([['a', 'b'], ['a']])).toEqual(['a']);
    expect(valuesOnAllNameservers([['a'], ['b']])).toEqual([]);
    expect(valuesOnAllNameservers([['a', 'b']])).toEqual(['a', 'b']);
    expect(valuesOnAllNameservers([])).toEqual([]);
  });
});
