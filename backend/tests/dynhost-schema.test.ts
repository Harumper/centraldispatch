// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Regression tests for the DynHost Zod schema.
 *
 * Bug: DynHostProviderSchema only allowed 'OVH' while the DynHostTab form
 * (and the Prisma DynHostProvider enum) offer OVH_API, NOIP, DYNDNS and
 * CLOUDFLARE — saving any of them 400'd with "Invalid request body".
 */
import { describe, it, expect } from '@jest/globals';
import { UpsertDynHostSchema } from '../src/schemas/dynhost.js';

describe('UpsertDynHostSchema', () => {
  it.each(['OVH', 'OVH_API', 'NOIP', 'DYNDNS', 'CLOUDFLARE'])(
    'accepts every provider the form offers: %s', (provider) => {
      const r = UpsertDynHostSchema.safeParse({
        provider, hostname: 'home.example.com', enabled: true, checkInterval: 300,
      });
      expect(r.success).toBe(true);
    }
  );

  it('accepts the update payload without credentials (keep saved ones)', () => {
    const r = UpsertDynHostSchema.safeParse({
      provider: 'OVH', hostname: 'home.example.com', enabled: false, checkInterval: 600,
    });
    expect(r.success).toBe(true);
  });

  it('accepts the create payload with credentials', () => {
    const r = UpsertDynHostSchema.safeParse({
      provider: 'OVH', hostname: 'home.example.com', enabled: true,
      checkInterval: 300, username: 'user', password: 'secret',
    });
    expect(r.success).toBe(true);
  });

  it('rejects an unknown provider', () => {
    expect(UpsertDynHostSchema.safeParse({
      provider: 'GANDI', hostname: 'home.example.com',
    }).success).toBe(false);
  });
});
