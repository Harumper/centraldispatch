// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * transport.respondingTimeouts on generated entry points.
 *
 * Traefik v3 defaults readTimeout to 60s, which kills any upload whose single
 * request takes >60s to read — a docker push of a ~300MB layer can never
 * succeed. The generator must emit respondingTimeouts for every HTTP(S)
 * entry point, on all three emission paths (DB loop, legacy fallback,
 * internal-dispatcher fallback), honouring per-entrypoint values with
 * defaults read=600s / write=0s (unlimited) / idle=180s (Traefik's own).
 */
import { describe, it, expect } from '@jest/globals';
import { generateStaticConfig } from '../src/services/traefik/staticConfigGenerator.js';

interface EpConfig {
  address: string;
  transport?: { respondingTimeouts: Record<string, string> };
}

const baseInstance = {
  name: 'test', role: 'MASTER', parentId: null,
  dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443,
  dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null,
  config: null,
};

const ep = (over: Record<string, unknown>) => ({
  name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP',
  proxyProtocol: false, forwardedHeaders: true, certResolver: null,
  readTimeoutSec: 600, writeTimeoutSec: 0, idleTimeoutSec: 180,
  ...over,
});

const epsOf = (cfg: Record<string, unknown>) => cfg.entryPoints as Record<string, EpConfig>;

describe('respondingTimeouts — DB entry point loop', () => {
  it('emits stored per-entrypoint values on HTTP and HTTPS entry points', () => {
    const cfg = generateStaticConfig({
      ...baseInstance,
      entryPoints: [
        ep({ name: 'web', port: 80, routingMode: 'HTTP' }),
        ep({ name: 'websecure', port: 443, routingMode: 'HTTPS', readTimeoutSec: 1200, writeTimeoutSec: 30, idleTimeoutSec: 90 }),
      ],
    }, null);
    expect(epsOf(cfg).web.transport).toEqual({
      respondingTimeouts: { readTimeout: '600s', writeTimeout: '0s', idleTimeout: '180s' },
    });
    expect(epsOf(cfg).websecure.transport).toEqual({
      respondingTimeouts: { readTimeout: '1200s', writeTimeout: '30s', idleTimeout: '90s' },
    });
  });

  it('does NOT emit transport for TCP/UDP passthrough entry points', () => {
    const cfg = generateStaticConfig({
      ...baseInstance,
      entryPoints: [
        ep({ name: 'ssh', port: 22, routingMode: 'TCP_PASSTHROUGH' }),
        ep({ name: 'dns', port: 53, transport: 'UDP', routingMode: 'UDP_PASSTHROUGH' }),
      ],
    }, null);
    expect(epsOf(cfg).ssh.transport).toBeUndefined();
    expect(epsOf(cfg).dns.transport).toBeUndefined();
  });

  it('falls back to defaults when the row misses the fields (old callers/mocks)', () => {
    const legacyEp = ep({ name: 'web' }) as Record<string, unknown>;
    delete legacyEp.readTimeoutSec; delete legacyEp.writeTimeoutSec; delete legacyEp.idleTimeoutSec;
    const cfg = generateStaticConfig({ ...baseInstance, entryPoints: [legacyEp] } as never, null);
    expect(epsOf(cfg).web.transport?.respondingTimeouts.readTimeout).toBe('600s');
  });
});

describe('respondingTimeouts — fallback paths (no entry points in DB)', () => {
  it('master/standalone fallback: web and websecure both carry the defaults', () => {
    const cfg = generateStaticConfig({ ...baseInstance, entryPoints: [] }, null);
    for (const name of ['web', 'websecure']) {
      expect(epsOf(cfg)[name].transport).toEqual({
        respondingTimeouts: { readTimeout: '600s', writeTimeout: '0s', idleTimeout: '180s' },
      });
    }
  });

  it('internal dispatcher fallback: web carries the defaults', () => {
    const cfg = generateStaticConfig({
      ...baseInstance, role: 'DISPATCHER', parentId: 'some-master-id', entryPoints: [],
    }, null);
    expect(epsOf(cfg).web.transport?.respondingTimeouts.readTimeout).toBe('600s');
  });
});
