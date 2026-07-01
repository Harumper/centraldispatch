/**
 * EXP02-ACME / EXP02-EMITTER — pure orchestration of the DNS-01 issuance.
 * B2: an order can carry MULTIPLE authorizations (wildcard + apex) → several TXT
 * values under the same name. Fakes record the call order; asserts:
 *  - order: prepareOrder → purge → createTxt(ALL) → poll(ALL) → finalize → cleanup(ALL);
 *  - cleanup deletes EVERY id on success AND on failure (finally);
 *  - poll waits until ALL expected values are visible (1/2 seen → keeps waiting).
 * No acme-client / ovhService / network involved.
 */
import { describe, it, expect, jest } from '@jest/globals';
import { issueWildcard, valuesOnAllNameservers, type OvhTxtPort, type AcmePort, type PropagationProbe } from '../src/services/acme/wildcardIssuer.js';

const TXT = ['keyauth-wildcard', 'keyauth-apex']; // 2 authorizations (wildcard + apex)
const IDS = [42, 43];

function harness(overrides: {
  finalize?: () => Promise<{ certificate: string; privateKey: string }>;
  resolve?: () => Promise<string[]>;
} = {}) {
  const calls: string[] = [];
  const ovh: OvhTxtPort = {
    createChallengeTxt: jest.fn(async (values: string[]) => { calls.push(`createTxt(${values.join(',')})`); return { ids: IDS }; }),
    deleteChallengeTxt: jest.fn(async (ids: number[]) => { calls.push(`deleteTxt(${ids.join(',')})`); }),
    purgeChallengeTxt: jest.fn(async () => { calls.push('purge'); }),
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

describe('issueWildcard — dual-TXT DNS-01 order + cleanup', () => {
  it('happy path: prepareOrder → purge → createTxt(both) → poll → finalize → cleanup(both)', async () => {
    const h = harness();
    const res = await issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 1000, pollIntervalMs: 1 });
    expect(res).toEqual({ certificate: 'CERT', privateKey: 'KEY' });
    expect(h.calls).toEqual(['prepareOrder', 'purge', `createTxt(${TXT.join(',')})`, 'poll', 'finalize', `deleteTxt(${IDS.join(',')})`]);
    expect(h.ovh.createChallengeTxt).toHaveBeenCalledWith(TXT);   // BOTH values published
    expect(h.ovh.deleteChallengeTxt).toHaveBeenCalledWith(IDS);   // BOTH ids cleaned up
  });

  it('crash-safety: purge before createTxt', async () => {
    const h = harness();
    await issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe });
    expect(h.calls.indexOf('purge')).toBeLessThan(h.calls.indexOf(`createTxt(${TXT.join(',')})`));
  });

  it('cleanup on FAILURE deletes BOTH ids (finally)', async () => {
    const h = harness({ finalize: async () => { throw new Error('acme validation failed'); } });
    await expect(
      issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 1000, pollIntervalMs: 1 })
    ).rejects.toThrow('acme validation failed');
    expect(h.ovh.deleteChallengeTxt).toHaveBeenCalledWith(IDS);
    expect(h.calls[h.calls.length - 1]).toBe(`deleteTxt(${IDS.join(',')})`);
  });

  it('all-NS intersection: a value counts only if present on EVERY authoritative NS', () => {
    expect(valuesOnAllNameservers([['a', 'b'], ['a', 'b']])).toEqual(['a', 'b']); // both NS agree
    expect(valuesOnAllNameservers([['a', 'b'], ['a']])).toEqual(['a']);           // 'b' missing on NS2
    expect(valuesOnAllNameservers([['a'], ['b']])).toEqual([]);                    // disjoint → nothing propagated
    expect(valuesOnAllNameservers([['a', 'b']])).toEqual(['a', 'b']);             // single NS
    expect(valuesOnAllNameservers([])).toEqual([]);                               // no NS discovered
  });

  it('poll waits for ALL: only 1 of 2 propagated → timeout, no validation, both cleaned up', async () => {
    const h = harness({ resolve: async () => [TXT[0]] }); // apex TXT never appears
    await expect(
      issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 0, pollIntervalMs: 1 })
    ).rejects.toThrow(/not propagated within/);
    expect(h.acme.finalizeOrder).not.toHaveBeenCalled();
    expect(h.ovh.deleteChallengeTxt).toHaveBeenCalledWith(IDS);
  });
});
