// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A2-NETLIFE — pure decision for cd-ctrl teardown safety.
 *
 * The app removes a dispatcher's cd-ctrl on delete, but only if no container
 * OTHER THAN the Master remains on it (the Master is expected there — multi-homed
 * — and is detached first). This tests that decision; the create/attach/detach
 * side (provision/teardown) is Docker/DB I/O verified in prod (see procedure).
 */
import { describe, it, expect } from '@jest/globals';
import { nonMasterMembers } from '../src/services/traefik/networkLifecycle.js';

describe('nonMasterMembers — teardown safety', () => {
  it('only the Master left → empty → safe to remove the cd-ctrl', () => {
    expect(nonMasterMembers(['traefik-main'], 'traefik-main')).toEqual([]);
  });

  it('a WAF/other container still on it → non-empty → DO NOT remove, warn', () => {
    expect(nonMasterMembers(['traefik-main', 'waf-demo'], 'traefik-main')).toEqual(['waf-demo']);
  });

  it('empty network (already drained) → empty', () => {
    expect(nonMasterMembers([], 'traefik-main')).toEqual([]);
  });

  it('no known Master (standalone / parent gone) → every member counts as non-Master', () => {
    expect(nonMasterMembers(['something'], null)).toEqual(['something']);
  });
});
