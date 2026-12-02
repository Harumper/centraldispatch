// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 3B — Site 3 : le réseau du sidecar WAF est dérivé du dispatcher via
 * controlNetworkName (même source de vérité que le deploy réel = plan.applied),
 * plus jamais le champ vestigial dockerNetwork ni le flat traefik_network disparu.
 */
import { describe, it, expect } from '@jest/globals';
import { resolveWafNetwork } from '../src/services/waf/wafContainerOps.js';
import { controlNetworkName } from '../src/services/traefik/dockerClient.js';

describe('resolveWafNetwork (site 3)', () => {
  it('dérive cd-ctrl-<slug> — identique à controlNetworkName (source du deploy réel)', () => {
    expect(resolveWafNetwork({ containerName: 'traefik-demo' })).toBe('cd-ctrl-demo');
    expect(resolveWafNetwork({ containerName: 'traefik-demo' }))
      .toBe(controlNetworkName('traefik-demo'));
  });

  it('ne retombe JAMAIS sur traefik_network', () => {
    expect(resolveWafNetwork({ containerName: 'traefik-main' })).not.toBe('traefik_network');
  });

  it('containerName absent → fail-fast (pas de réseau fantôme)', () => {
    expect(() => resolveWafNetwork({ containerName: '' })).toThrow(/no containerName/);
  });
});
