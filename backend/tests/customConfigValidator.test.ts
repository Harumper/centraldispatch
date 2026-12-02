// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * FEAT-CUSTOMCFG — validateCustomDynamicConfig: shape validation of raw Traefik
 * dynamic-config YAML before it is written to custom.yml.
 */
import { describe, it, expect } from '@jest/globals';
import { validateCustomDynamicConfig } from '../src/utils/customConfigValidator.js';

describe('validateCustomDynamicConfig', () => {
  it('accepts a valid http dynamic config', () => {
    const yaml = `
http:
  routers:
    my-router:
      rule: "Host(\`netbird.example.com\`)"
      service: netbird
  services:
    netbird:
      loadBalancer:
        servers:
          - url: "h2c://10.0.10.50:80"
`;
    const r = validateCustomDynamicConfig(yaml);
    expect(r.ok).toBe(true);
  });

  it('accepts tcp + tls top-level keys (SNI routing use case)', () => {
    const r = validateCustomDynamicConfig('tcp:\n  routers: {}\ntls:\n  options: {}\n');
    expect(r.ok).toBe(true);
  });

  it('rejects broken YAML', () => {
    const r = validateCustomDynamicConfig('http:\n  routers:\n  - this: [is: broken');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/invalid YAML/i);
  });

  it('rejects a disallowed top-level key (e.g. providers)', () => {
    const r = validateCustomDynamicConfig('providers:\n  docker: {}\n');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/disallowed top-level keys: providers/);
  });

  it('rejects a mix of allowed + disallowed keys', () => {
    const r = validateCustomDynamicConfig('http:\n  routers: {}\nentryPoints:\n  web: {}\n');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/entryPoints/);
  });

  it('rejects a top-level that is not a mapping (array)', () => {
    const r = validateCustomDynamicConfig('- a\n- b\n');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/mapping/);
  });

  it('rejects a top-level scalar', () => {
    const r = validateCustomDynamicConfig('just a string');
    expect(r.ok).toBe(false);
  });

  it('rejects an empty mapping (no top-level keys)', () => {
    const r = validateCustomDynamicConfig('{}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/no top-level keys/);
  });

  it('rejects config larger than 256KB', () => {
    // Build a valid-ish but huge http config (> 256KB).
    const big = 'http:\n  routers:\n' + '    r: { rule: "x" }\n'.repeat(20000);
    const r = validateCustomDynamicConfig(big);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/too large/);
  });
});

describe('validateCustomDynamicConfig — structural checks (a malformed file freezes the whole dynamic directory)', () => {
  const bad = (y: string) => validateCustomDynamicConfig(y);
  it('router with a non-string rule is refused before being written', () => {
    const r = bad('http:\n  routers:\n    x:\n      rule: 1\n      service: s\n');
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.error).toMatch(/http\.routers\.x: rule must be a string/);
  });
  it('router without service / entryPoints not a list / middlewares not a list', () => {
    expect(bad('http:\n  routers:\n    x:\n      rule: "Host(`a`)"\n').ok).toBe(false);
    expect(bad('http:\n  routers:\n    x:\n      rule: "Host(`a`)"\n      service: s\n      entryPoints: websecure\n').ok).toBe(false);
    expect(bad('http:\n  routers:\n    x:\n      rule: "Host(`a`)"\n      service: s\n      middlewares: auth\n').ok).toBe(false);
  });
  it('service without servers / http server without url / tcp server without address', () => {
    expect(bad('http:\n  services:\n    s:\n      loadBalancer: {}\n').ok).toBe(false);
    expect(bad('http:\n  services:\n    s:\n      loadBalancer:\n        servers:\n          - address: 1.2.3.4:80\n').ok).toBe(false);
    expect(bad('tcp:\n  services:\n    s:\n      loadBalancer:\n        servers:\n          - url: http://x\n').ok).toBe(false);
    expect(bad('http:\n  services:\n    s:\n      foo: bar\n').ok).toBe(false);
  });
  it('middleware must have exactly one type key with a mapping value', () => {
    expect(bad('http:\n  middlewares:\n    m:\n      headers: {}\n      compress: {}\n').ok).toBe(false);
    expect(bad('http:\n  middlewares:\n    m: compress\n').ok).toBe(false);
  });
  it('still accepts a valid, complete config (routers + services + middlewares + serversTransports + tcp + tls)', () => {
    const r = validateCustomDynamicConfig(`
http:
  routers:
    api:
      rule: "Host(\`api.example.test\`)"
      service: api
      entryPoints: [websecure]
      middlewares: [secure]
      priority: 5
  services:
    api:
      loadBalancer:
        servers:
          - url: "https://10.0.0.9:8443"
        serversTransport: my-ca
    mirror:
      mirroring:
        service: api
  middlewares:
    secure:
      headers:
        frameDeny: true
  serversTransports:
    my-ca:
      rootCAs: ["/certs/ca.pem"]
tcp:
  routers:
    ssh:
      rule: "HostSNI(\`*\`)"
      service: ssh
      entryPoints: [ssh]
  services:
    ssh:
      loadBalancer:
        servers:
          - address: "10.0.0.2:22"
udp:
  routers:
    dns:
      service: dns
      entryPoints: [dns]
  services:
    dns:
      loadBalancer:
        servers:
          - address: "10.0.0.53:53"
tls:
  options: {}
`);
    expect(r.ok).toBe(true);
  });
});
