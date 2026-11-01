// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot passthrough (option B), P2 — the core matrix (pure): every refusal BY NAME, the valid combinations kept (forceHttps
 * and lan-only are not inputs: never refused; a Dispatcher-terminated domain; a domain served by the Master alone), and
 * the core route API refuses the field by name (strict schema: the Pro endpoint is the only way to set it).
 */
import { describe, it, expect } from '@jest/globals';
import { passthroughBlockers, PASSTHROUGH_MESSAGES, type PassthroughContext } from '../src/services/traefik/passthroughGuard.js';
import { CreateRouteSchema, UpdateRouteSchema } from '../src/schemas/route.js';

const ok = (): PassthroughContext => ({
  route: { id: 'r1', type: 'HTTP', subdomain: 'nas', pathPrefix: null, tlsEnabled: true },
  domain: { wafEnabled: false, tlsTermination: 'MASTER', certificateType: 'LETSENCRYPT', traefik: { role: 'MASTER', parentId: null }, otherRoutes: [{ subdomain: 'www' }] },
  agentBackendIds: ['b1'],
  junctions: [{ backendId: 'b1', protocol: 'https' }],
});
const tweak = (fn: (c: PassthroughContext) => void) => { const c = ok(); fn(c); return passthroughBlockers(c); };

describe('passthrough matrix (pure)', () => {
  it('valid: a domain served by the Master alone; a Dispatcher-terminated domain (wish DISPATCHER)', () => {
    expect(passthroughBlockers(ok())).toEqual([]);
    expect(tweak((c) => { c.domain.traefik = { role: 'DISPATCHER', parentId: 'm' }; c.domain.tlsTermination = 'DISPATCHER'; })).toEqual([]);
  });

  it.each([
    ['WAF', (c: PassthroughContext) => { c.domain.wafEnabled = true; }],
    ['NO_AGENT', (c: PassthroughContext) => { c.agentBackendIds = []; }],
    ['NO_HTTPS_JUNCTION', (c: PassthroughContext) => { c.junctions = [{ backendId: 'b1', protocol: 'http' }]; }],
    ['NO_HTTPS_JUNCTION', (c: PassthroughContext) => { c.junctions = [{ backendId: 'b2', protocol: 'https' }]; }], // https, but to another backend
    ['MASTER_ON_DISPATCHER', (c: PassthroughContext) => { c.domain.traefik = { role: 'DISPATCHER', parentId: 'm' }; }],
    ['STANDALONE_DISPATCHER', (c: PassthroughContext) => { c.domain.traefik = { role: 'DISPATCHER', parentId: null }; c.domain.tlsTermination = 'DISPATCHER'; }],
    ['NO_INSTANCE', (c: PassthroughContext) => { c.domain.traefik = null; }],
    ['NOT_HTTP', (c: PassthroughContext) => { c.route.type = 'TCP'; }],
    ['NO_TLS', (c: PassthroughContext) => { c.route.tlsEnabled = false; }],
    ['NO_TLS', (c: PassthroughContext) => { c.domain.certificateType = 'NONE'; }],
    ['WILDCARD_HOST', (c: PassthroughContext) => { c.route.subdomain = '*'; }],
    ['WILDCARD_HOST', (c: PassthroughContext) => { c.route.subdomain = '*.api'; }],
    ['PATH_PREFIX', (c: PassthroughContext) => { c.route.pathPrefix = '/api'; }],
    ['HOST_SHARED', (c: PassthroughContext) => { c.domain.otherRoutes.push({ subdomain: 'nas' }); }],
  ])('refused by name: %s', (code, fn) => {
    expect(tweak(fn)).toEqual([code]);
    expect(PASSTHROUGH_MESSAGES[code as keyof typeof PASSTHROUGH_MESSAGES]).toBeTruthy();
  });

  it('every blocker is named at once (no early return hiding one)', () => {
    expect(tweak((c) => { c.domain.wafEnabled = true; c.agentBackendIds = []; c.domain.traefik = { role: 'DISPATCHER', parentId: 'm' }; }))
      .toEqual(['WAF', 'NO_AGENT', 'MASTER_ON_DISPATCHER']);
  });

  it('the core route API refuses tlsPassthrough by name (create and update)', () => {
    for (const schema of [UpdateRouteSchema, CreateRouteSchema]) {
      const r = schema.safeParse({ name: 'x', domainId: '11111111-1111-4111-8111-111111111111', serviceUrl: 'http://x:80', tlsPassthrough: true });
      expect(r.success).toBe(false);
      expect(JSON.stringify(r.error?.issues)).toContain('tlsPassthrough');
    }
  });
});
