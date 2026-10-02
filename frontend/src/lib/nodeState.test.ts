// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { wafRuntime, isWafDegraded, unreachableBackends, sslBadgeText } from './nodeState';

describe('nodeState', () => {
  it('wafRuntime mirrors useWafSummary: RUNNING→running, STOPPED/NOT_FOUND/error→degraded, NOT_DEPLOYED/no data→toDeploy, loading', () => {
    const d = (status: 'RUNNING' | 'STOPPED' | 'NOT_FOUND' | 'NOT_DEPLOYED') => ({ data: { enabled: true, status, network: null } });
    expect(wafRuntime(d('RUNNING'))).toBe('running');
    expect(wafRuntime(d('STOPPED'))).toBe('stopped');
    expect(wafRuntime(d('NOT_FOUND'))).toBe('missing');
    expect(wafRuntime(d('NOT_DEPLOYED'))).toBe('toDeploy');
    expect(wafRuntime({ isError: true })).toBe('error');
    expect(wafRuntime({ isLoading: true })).toBe('loading');
    expect(['stopped', 'missing', 'error'].every(r => isWafDegraded(r as never))).toBe(true);
    expect(isWafDegraded('running')).toBe(false); expect(isWafDegraded('toDeploy')).toBe(false);
  });
  it('unreachableBackends: only reachable === false counts (never-checked backends are not failures)', () => {
    expect(unreachableBackends([{ backend: { host: 'a', reachable: false, lastError: 'DNS' } }, { backend: { host: 'b', reachable: true } }, { backend: { host: 'c' } }, { backend: null }])).toEqual([{ host: 'a', reachable: false, lastError: 'DNS' }]);
  });
  it('sslBadgeText: LETSENCRYPT + mode, plain SSL without mode, null otherwise', () => {
    expect(sslBadgeText('LETSENCRYPT', 'DNS_WILDCARD')).toBe('SSL · wildcard');
    expect(sslBadgeText('LETSENCRYPT', 'HTTP_PER_HOST')).toBe('SSL · per-host');
    expect(sslBadgeText('LETSENCRYPT')).toBe('SSL');
    expect(sslBadgeText('NONE', 'DNS_WILDCARD')).toBeNull();
  });
});
