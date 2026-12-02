// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A2/NETWORK — Stage 1 foundation (inert helpers + admin schema).
 * Covers the pure pieces (no Docker daemon): network-name derivation, the
 * external-network convention, and the cd-ext-* validation of the admin endpoint.
 * Wiring into createContainer (topology) lands in Stage 2 and is not tested here.
 */
import { describe, it, expect } from '@jest/globals';
import { controlNetworkName, isExternal } from '../src/services/traefik/dockerClient.js';
import { UpdateExternalNetworksSchema } from '../src/schemas/traefikInstance.js';

describe('controlNetworkName', () => {
  it('derives cd-ctrl-<slug> by stripping the traefik- prefix', () => {
    expect(controlNetworkName('traefik-demo')).toBe('cd-ctrl-demo');
    expect(controlNetworkName('traefik-main')).toBe('cd-ctrl-main');
  });
});

describe('isExternal', () => {
  it('is true only for the cd-ext-* convention', () => {
    expect(isExternal('cd-ext-netbird')).toBe(true);
    expect(isExternal('cd-ctrl-demo')).toBe(false);
    expect(isExternal('traefik_network')).toBe(false);
  });
});

describe('UpdateExternalNetworksSchema', () => {
  it('accepts cd-ext-* names', () => {
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: ['cd-ext-netbird'] }).success).toBe(true);
  });

  it('accepts an empty list (clears external networks)', () => {
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: [] }).success).toBe(true);
  });

  it('rejects the flat traefik_network', () => {
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: ['traefik_network'] }).success).toBe(false);
  });

  it('rejects an app-managed cd-ctrl-* name (cannot be requested as external)', () => {
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: ['cd-ctrl-demo'] }).success).toBe(false);
  });

  it('rejects an arbitrary network name', () => {
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: ['../evil'] }).success).toBe(false);
  });

  it('rejects unknown keys (strict)', () => {
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: ['cd-ext-x'], extra: 1 }).success).toBe(false);
  });

  it('rejects more than 16 networks', () => {
    const many = Array.from({ length: 17 }, (_, i) => `cd-ext-n${i}`);
    expect(UpdateExternalNetworksSchema.safeParse({ externalNetworks: many }).success).toBe(false);
  });
});
