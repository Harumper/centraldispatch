// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * custom.yml collision detection — including `http.serversTransports`, where
 * the generator emits the level-1 `insecure-skip-verify` transport. A custom
 * transport of the same name overrides it silently unless flagged here.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCustomConfigCollisions } from '../src/utils/customConfigCollisions.js';

const generated = {
  http: {
    routers: { 'router-pve-aaaaaaaa': { rule: 'Host(`pve.lab`)', service: 'service-pve-aaaaaaaa' } },
    services: { 'service-pve-aaaaaaaa': { loadBalancer: { servers: [{ url: 'https://10.0.0.50:8006' }], serversTransport: 'insecure-skip-verify' } } },
    middlewares: { 'secure-headers': { headers: {} } },
    serversTransports: { 'insecure-skip-verify': { insecureSkipVerify: true } },
  },
};

describe('detectCustomConfigCollisions', () => {
  it('flags a custom serversTransport that redefines the generated insecure-skip-verify', () => {
    const custom = { http: { serversTransports: { 'insecure-skip-verify': { insecureSkipVerify: false }, 'my-ca': { rootCAs: ['/certs/ca.pem'] } } } };
    expect(detectCustomConfigCollisions(custom, generated)).toEqual([
      { type: 'serversTransport', protocol: 'http', name: 'insecure-skip-verify', source: 'override-generated' },
    ]);
  });

  it('a custom transport with its own name is not a collision', () => {
    const custom = { http: { serversTransports: { 'my-ca': { rootCAs: ['/certs/ca.pem'] } } } };
    expect(detectCustomConfigCollisions(custom, generated)).toEqual([]);
  });

  it('still reports router/service/middleware overrides alongside', () => {
    const custom = { http: { middlewares: { 'secure-headers': { headers: { frameDeny: false } } }, serversTransports: { 'insecure-skip-verify': {} } } };
    expect(detectCustomConfigCollisions(custom, generated).map(c => `${c.type}:${c.name}`))
      .toEqual(['middleware:secure-headers', 'serversTransport:insecure-skip-verify']);
  });

  it('tolerates a malformed serversTransports value and missing docs', () => {
    expect(detectCustomConfigCollisions({ http: { serversTransports: ['oops'] } }, generated)).toEqual([]);
    expect(detectCustomConfigCollisions(null, generated)).toEqual([]);
  });
});
