// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 5 — the recommender, table-driven: each combination of MEASURED facts → the expected
 * recommendation; only upward or a flag, never a downgrade, never from a stale measure, never duplicating the agent.
 */
import { describe, it, expect } from 'vitest';
import { recommendJunction, recommendService, chainFailure, sanForServerName, type PostureReco } from './postureRecommend';

const NOW = new Date('2026-10-16T12:00:00Z');
const FRESH = '2026-10-15T12:00:00Z';
const j = (over: Record<string, unknown> = {}) => ({
  id: 'j1', port: 443, protocol: 'https', backend: { host: '10.0.0.5' } as never, tlsProbedAt: FRESH, tlsSpeaks: true, tlsChainValid: true,
  tlsAnswersClear: false, tlsProbeName: '10.0.0.5', tlsNotAfter: '2027-06-01T00:00:00Z', tlsVerifyError: null, tlsSans: ['app.example.test'],
  verifyServerName: null, verifyAnchorId: null, verifyByAgent: false, ...over,
});
const reco = (over: Record<string, unknown>, skip: boolean) => recommendJunction(j(over), skip, { now: NOW });

describe('the table', () => {
  it.each<[string, Record<string, unknown>, boolean, PostureReco[]]>([
    ['TLS + chain valid on public roots, verification skipped → verified (public roots), skip off first', {}, true,
      [{ kind: 'upgrade', to: 'public', prefill: { serverName: null, anchorId: null }, needsAnchor: false, prerequisite: 'skipVerifyOff' }]],
    ['chain valid but for another name (IP backend) → verified on the measured SAN', { tlsChainValid: false, tlsVerifyError: 'ERR_TLS_CERT_ALTNAME_INVALID' }, true,
      [{ kind: 'upgrade', to: 'public', prefill: { serverName: 'app.example.test', anchorId: null }, needsAnchor: false, prerequisite: 'skipVerifyOff' }]],
    ['untrusted chain (self-signed / private CA) → verified with an anchor (private CA or pin), SAN pre-filled', { tlsChainValid: false, tlsVerifyError: 'DEPTH_ZERO_SELF_SIGNED_CERT' }, true,
      [{ kind: 'upgrade', to: 'anchor', prefill: { serverName: 'app.example.test', anchorId: null }, needsAnchor: true, prerequisite: 'skipVerifyOff' }]],
    ['valid WITH the anchor already set → verified with that anchor', { verifyAnchorId: 'a1', verifyServerName: 'app.example.test', tlsProbeName: 'app.example.test' }, true,
      [{ kind: 'upgrade', to: 'anchor', prefill: { serverName: 'app.example.test', anchorId: 'a1' }, needsAnchor: false, prerequisite: 'skipVerifyOff' }]],
    ['untrusted although an anchor is set → that anchor does not fit: another one needed', { verifyAnchorId: 'a1', tlsChainValid: false, tlsVerifyError: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' }, true,
      [{ kind: 'upgrade', to: 'anchor', prefill: { serverName: 'app.example.test', anchorId: null }, needsAnchor: true, prerequisite: 'skipVerifyOff' }]],
    ['config claims verified, the probe does not validate → honesty alert with the fix, no action', { tlsChainValid: false, tlsVerifyError: 'ERR_TLS_CERT_ALTNAME_INVALID' }, false,
      [{ kind: 'claimOverstated', name: '10.0.0.5', error: 'ERR_TLS_CERT_ALTNAME_INVALID', fix: { serverName: 'app.example.test', needsAnchor: false } }]],
    ['verified and measured so → nothing', {}, false, []],
    ['configured https, the backend speaks no TLS → said (no fake upgrade)', { tlsSpeaks: false, tlsChainValid: null, tlsAnswersClear: true, tlsNotAfter: null }, false, [{ kind: 'noTls', configuredHttps: true }]],
    ['http junction, clear only → op advice: enable TLS on the backend', { protocol: 'http', tlsSpeaks: false, tlsChainValid: null, tlsAnswersClear: true, tlsNotAfter: null }, false, [{ kind: 'noTls', configuredHttps: false }]],
    ['http junction, the port speaks TLS → TLS available (switch the junction to https)', { protocol: 'http' }, false, [{ kind: 'tlsAvailable' }]],
    ['TLS AND clear on the port → close the clear port (downgrade risk)', { tlsAnswersClear: true }, false, [{ kind: 'mixedClear' }]],
    ['backend certificate expiring within 21 days → flag', { tlsNotAfter: '2026-10-26T00:00:00Z' }, false, [{ kind: 'certExpiring', date: '2026-10-26T00:00:00Z', days: 9 }]],
    ['backend certificate expired → flag, no upgrade proposed on it', { tlsChainValid: false, tlsVerifyError: 'CERT_HAS_EXPIRED', tlsNotAfter: '2026-10-01T00:00:00Z' }, true, [{ kind: 'certExpired', date: '2026-10-01T00:00:00Z' }]],
    ['unknown chain failure → said, no confident upgrade', { tlsChainValid: false, tlsVerifyError: 'SOMETHING_ELSE' }, true, [{ kind: 'chainInvalid', error: 'SOMETHING_ELSE' }]],
    ['backend managed by the agent → « managed by the agent », nothing else', { verifyByAgent: true, tlsChainValid: false }, true, [{ kind: 'agentManaged' }]],
    ['stale probe → re-probe first, no confident recommendation', { tlsProbedAt: '2026-09-01T00:00:00Z' }, true, [{ kind: 'reprobe', probedAt: '2026-09-01T00:00:00Z' }]],
    ['never probed → re-probe first', { tlsProbedAt: null }, true, [{ kind: 'reprobe', probedAt: null }]],
  ])('%s', (_label, over, skip, expected) => {
    expect(reco(over, skip)).toEqual(expected);
  });
});

describe('golden rule', () => {
  it('never a downgrade: over every combination of facts, only upgrades, flags or the honesty alert — no clear, no skip, nothing applied', () => {
    const bools = [true, false, null];
    const errors = [null, 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'CERT_HAS_EXPIRED', 'X'];
    const ALLOWED = new Set(['upgrade', 'claimOverstated', 'noTls', 'tlsAvailable', 'chainInvalid', 'mixedClear', 'certExpiring', 'certExpired', 'agentManaged', 'reprobe']);
    let n = 0;
    for (const protocol of ['https', 'http']) for (const speaks of bools) for (const valid of bools) for (const clear of bools) for (const err of errors) for (const skip of [true, false]) for (const anchor of [null, 'a1']) {
      const out = reco({ protocol, tlsSpeaks: speaks, tlsChainValid: valid, tlsAnswersClear: clear, tlsVerifyError: err, verifyAnchorId: anchor }, skip);
      for (const r of out) {
        n++;
        expect(ALLOWED.has(r.kind)).toBe(true);
        expect(JSON.stringify(r)).not.toMatch(/insecureSkipVerify|"protocol"|"http"/);
        if (r.kind === 'upgrade') { expect(skip).toBe(true); expect(protocol).toBe('https'); expect(speaks).toBe(true); } // only from « unverified » up, on a backend that speaks TLS
        if (r.kind === 'claimOverstated') expect(skip).toBe(false);
      }
    }
    expect(n).toBeGreaterThan(100);
  });

  it('the service: one prefill (the first upgrade) for the guarded route; none when nothing is upward', () => {
    const svc = { insecureSkipVerify: true, backends: [j({ id: 'a', tlsChainValid: false, tlsVerifyError: 'ERR_TLS_CERT_ALTNAME_INVALID' }), j({ id: 'b', protocol: 'http', tlsSpeaks: false, tlsChainValid: null })] };
    const { items, apply } = recommendService(svc as never, { now: NOW });
    expect(items.map((i) => [i.junctionId, i.kind, i.target])).toEqual([['a', 'upgrade', '10.0.0.5:443'], ['b', 'noTls', '10.0.0.5:443']]);
    expect(apply).toMatchObject({ kind: 'upgrade', prefill: { serverName: 'app.example.test', anchorId: null } });
    expect(recommendService({ insecureSkipVerify: false, backends: [j()] } as never, { now: NOW }).apply).toBeNull();
  });

  it('helpers: Node error classes; SAN suggestion skips wildcards / IPs and the name already covered', () => {
    expect(['ERR_TLS_CERT_ALTNAME_INVALID', 'SELF_SIGNED_CERT_IN_CHAIN', 'CERT_HAS_EXPIRED', null].map(chainFailure)).toEqual(['name', 'trust', 'expired', 'unknown']);
    expect(sanForServerName(['*.example.test', '10.0.0.5', 'api.example.test'], '10.0.0.5')).toBe('api.example.test');
    expect(sanForServerName(['api.example.test'], 'api.example.test')).toBeNull();
  });
});
