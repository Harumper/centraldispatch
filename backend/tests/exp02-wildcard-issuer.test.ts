/**
 * EXP02-ACME / EXP02-EMITTER — pure orchestration of the DNS-01 issuance.
 * Fakes for the 3 ports record the call order; asserts:
 *  - order: prepareOrder → purge → createTxt(+refresh) → poll → finalize → cleanup;
 *  - cleanup runs on the FAILURE path too (finally);
 *  - crash-safety: purge happens BEFORE create.
 * No acme-client / ovhService / network involved.
 */
import { describe, it, expect, jest } from '@jest/globals';
import { issueWildcard, type OvhTxtPort, type AcmePort, type PropagationProbe } from '../src/services/acme/wildcardIssuer.js';

function harness(overrides: {
  finalize?: () => Promise<{ certificate: string; privateKey: string }>;
  resolve?: () => Promise<string[]>;
} = {}) {
  const calls: string[] = [];
  const TXT = 'keyauth-abc';

  const ovh: OvhTxtPort = {
    createChallengeTxt: jest.fn(async (v: string) => { calls.push(`createTxt(${v})`); return { id: 42 }; }),
    deleteChallengeTxt: jest.fn(async (id: number) => { calls.push(`deleteTxt(${id})`); }),
    purgeChallengeTxt: jest.fn(async () => { calls.push('purge'); }),
  };
  const acme: AcmePort = {
    prepareOrder: jest.fn(async () => { calls.push('prepareOrder'); return { dnsTxtValue: TXT }; }),
    finalizeOrder: jest.fn(overrides.finalize ?? (async () => { calls.push('finalize'); return { certificate: 'CERT', privateKey: 'KEY' }; })),
  };
  const probe: PropagationProbe = {
    resolveChallengeTxt: jest.fn(overrides.resolve ?? (async () => { calls.push('poll'); return [TXT]; })),
  };
  return { calls, ovh, acme, probe, TXT };
}

describe('issueWildcard — DNS-01 order + cleanup', () => {
  it('happy path: prepareOrder → purge → createTxt(+refresh) → poll → finalize → cleanup', async () => {
    const h = harness();
    const res = await issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 1000, pollIntervalMs: 1 });

    expect(res).toEqual({ certificate: 'CERT', privateKey: 'KEY' });
    // exact order — createTxt bundles the OVH zone refresh (ovhService.ts:140)
    expect(h.calls).toEqual(['prepareOrder', 'purge', `createTxt(${h.TXT})`, 'poll', 'finalize', 'deleteTxt(42)']);
  });

  it('crash-safety: purge happens BEFORE createTxt', async () => {
    const h = harness();
    await issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe });
    expect(h.calls.indexOf('purge')).toBeLessThan(h.calls.indexOf(`createTxt(${h.TXT})`));
  });

  it('cleanup on FAILURE: finalize throws → issueWildcard rejects, TXT still deleted', async () => {
    const h = harness({ finalize: async () => { throw new Error('acme validation failed'); } });
    await expect(
      issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 1000, pollIntervalMs: 1 })
    ).rejects.toThrow('acme validation failed');
    expect(h.ovh.deleteChallengeTxt).toHaveBeenCalledWith(42); // finally ran
    expect(h.calls[h.calls.length - 1]).toBe('deleteTxt(42)');
  });

  it('bounded poll: never propagates → rejects with timeout, TXT still cleaned up', async () => {
    const h = harness({ resolve: async () => [] }); // never returns the expected value
    await expect(
      issueWildcard({ ovh: h.ovh, acme: h.acme, probe: h.probe }, { pollTimeoutMs: 0, pollIntervalMs: 1 })
    ).rejects.toThrow(/not propagated within/);
    expect(h.acme.finalizeOrder).not.toHaveBeenCalled(); // never validated on stale TXT
    expect(h.ovh.deleteChallengeTxt).toHaveBeenCalledWith(42); // still cleaned up
  });
});
