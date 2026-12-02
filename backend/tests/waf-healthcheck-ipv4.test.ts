// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF health check: the image probes http://localhost:$PORT/healthz, but
 * localhost resolves to [::1] there while nginx listens on IPv4 only → every
 * WAF was permanently "unhealthy" while serving traffic. The container is now
 * created with an explicit Healthcheck override on 127.0.0.1 (effective on the
 * next redeploy, no image rebuild needed), honouring the instance's wafPort.
 */
import { describe, it, expect, jest } from '@jest/globals';

const created: Array<Record<string, unknown>> = [];
// wafConfigGenerator instantiates its own dockerode client: mock the class itself.
const fakeDocker = {
  getImage: () => ({ inspect: async () => ({}) }),
  createContainer: async (cfg: Record<string, unknown>) => { created.push(cfg); return { id: 'w1', start: async () => {} }; },
};
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: fakeDocker,
  CONFIG_BASE_PATH: '/app/traefik-instances', HOST_CONFIG_PATH: '/data', HOST_CERTS_PATH: '/certs', TRAEFIK_IMAGE: 'traefik:test',
  controlNetworkName: (n: string) => `cd-ctrl-${n}`,
}));

const { createContainer } = await import('../src/services/waf/wafConfigGenerator.js');

describe('WAF container health check', () => {
  it('overrides the image HEALTHCHECK with an IPv4 probe on the configured wafPort', async () => {
    await createContainer(
      { id: 'd1', name: 'beta', containerName: 'traefik-beta', wafLevel: 'MEDIUM', wafMode: 'BLOCK', wafPort: 8090 } as never,
      'waf-beta', 'cd-ctrl-traefik-beta', 'http://traefik-beta:80', '/app/traefik-instances/traefik-beta/waf/exclusions.conf'
    );
    const hc = created[0].Healthcheck as { Test: string[]; Interval: number; Timeout: number; StartPeriod: number; Retries: number };
    expect(hc.Test).toEqual(['CMD-SHELL', 'wget --no-verbose --tries=1 --spider http://127.0.0.1:8090/healthz || exit 1']);
    expect(hc.Test.join(' ')).not.toContain('localhost');
    expect(hc).toMatchObject({ Interval: 30e9, Timeout: 10e9, StartPeriod: 10e9, Retries: 3 });
    // Port consistency: the probe hits the same port nginx is told to listen on.
    expect((created[0].Env as string[])).toContain('PORT=8090');
    expect(created[0].ExposedPorts).toEqual({ '8090/tcp': {} });
    // Brique 4-ter: the rules DIRECTORY (host path) bound read-only on the CRS plugins hook — not a file bind (atomic swaps).
    expect((created[0].HostConfig as { Binds: string[] }).Binds).toEqual(['/data/waf/traefik-beta/plugins:/opt/owasp-crs/plugins:ro']);
  });
});
