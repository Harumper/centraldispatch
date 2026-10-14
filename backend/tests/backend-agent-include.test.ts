// SPDX-License-Identifier: AGPL-3.0-or-later
/** Vue transit TLS, lot T5 — the gate of the agent presence: agents on (enabled + module) → certAgent { id } only; otherwise the plain backend. */
import { describe, it, expect } from '@jest/globals';
import { backendInclude, AGENT_PRESENCE } from '../src/utils/backendAgentInclude.js';

describe('backendInclude (T5)', () => {
  it('certAgent { id } only — never the token hash, fingerprints or version', () => {
    expect(AGENT_PRESENCE).toEqual({ include: { certAgent: { select: { id: true } } } });
    expect([backendInclude(true), backendInclude(false)]).toEqual([AGENT_PRESENCE, true]);
  });
  it('default: AGENT_ENABLED unset, no agent module loaded → the plain backend, as before', () => {
    delete process.env.AGENT_ENABLED;
    expect(backendInclude()).toBe(true);
    process.env.AGENT_ENABLED = 'true';
    expect(backendInclude()).toBe(true); // enabled, but the module is not loaded (here, as in the core edition)
    delete process.env.AGENT_ENABLED;
  });
});
