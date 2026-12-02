// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Instance create/update schemas — pinned on the REAL ContainerNew / InstanceDetail
 * payloads. `dockerNetwork` was removed from the forms (vestigial since A2) and a
 * stale sessionStorage draft kept sending `dockerNetwork: ''`, which the regex
 * rejected → 400 "dockerNetwork: Invalid" on every creation. The field is now
 * gone from the strict schemas (and the draft hook drops unknown keys).
 */
import { describe, it, expect } from '@jest/globals';
import { CreateTraefikInstanceSchema, UpdateTraefikInstanceSchema } from '../src/schemas/traefikInstance.js';

// Exactly what ContainerNew.tsx sends (INITIAL_FORM_DATA + the submit mapping).
const containerNewPayload = {
  name: 'lab', description: '', role: 'DISPATCHER', parentId: null,
  httpPort: 80, httpsPort: 443, dashboardPort: null,
  dockerEnabled: false, dockerExposedByDefault: false,
  wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
};

describe('CreateTraefikInstanceSchema', () => {
  it('accepts the ContainerNew payload (no dockerNetwork)', () => {
    const r = CreateTraefikInstanceSchema.safeParse(containerNewPayload);
    expect(r.success).toBe(true);
    if (r.success) expect('dockerNetwork' in r.data).toBe(false);
  });

  it('rejects a payload that still carries the dead dockerNetwork field (strict)', () => {
    for (const dockerNetwork of ['', null, 'traefik_network']) {
      const r = CreateTraefikInstanceSchema.safeParse({ ...containerNewPayload, dockerNetwork });
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0].code).toBe('unrecognized_keys');
    }
  });

  it('accepts a parent dispatcher with a uuid parentId', () => {
    const r = CreateTraefikInstanceSchema.safeParse({ ...containerNewPayload, parentId: '11111111-2222-3333-4444-555555555555' });
    expect(r.success).toBe(true);
  });
});

describe('UpdateTraefikInstanceSchema', () => {
  it('accepts the InstanceDetail edit payload (partial, no dockerNetwork)', () => {
    const r = UpdateTraefikInstanceSchema.safeParse({ name: 'lab', description: 'x', httpPort: 80, httpsPort: 443, dashboardPort: null, parentId: null });
    expect(r.success).toBe(true);
  });

  it('accepts an empty partial update', () => {
    expect(UpdateTraefikInstanceSchema.safeParse({}).success).toBe(true);
  });
});
