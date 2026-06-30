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
