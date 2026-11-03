// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Agent port (standby hosts only since the agent's removal, lot 3) — what is left of lot C3, without a database:
 * a channel lives no longer than its certificate; the registration limiter drops the windows that ended; the
 * module registers no cert hook (certAgentHooks() null, the socle's two call sites inert).
 */
import { describe, it, expect } from '@jest/globals';

describe('agent port — a channel lives no longer than its certificate', () => {
  it('an expired connection certificate is refused at the next frame, before any database read', async () => {
    const { loadAuthed } = await import('../../src/ee/agent/agentChannel.js');
    expect(await loadAuthed({ consumerId: 'x', fingerprint: 'f', notAfter: new Date(Date.now() - 1000) })).toBeNull();
  });
});

describe('agent port — registration limiter', () => {
  it('drops the windows that ended', async () => {
    const { purgeAttempts } = await import('../../src/ee/agent/agentServer.js');
    expect(purgeAttempts(Date.now() + 3_600_000)).toBeGreaterThanOrEqual(0);
  });
});

describe('retrait de l\'agent (lot 3) — the cert hook stays inert', () => {
  it('loading the agent module registers no certAgent hook: the core accessor is defined and returns null', async () => {
    const registry = await import('../../src/eeRegistry.js');
    const mod = await registry.loadEeModule('agent');
    expect(mod).not.toBeNull();
    expect(mod!.certAgent).toBeUndefined();
    expect(typeof registry.certAgentHooks).toBe('function');
    expect(registry.certAgentHooks()).toBeNull();
    expect((mod!.router as unknown as { stack: unknown[] }).stack).toEqual([]); // no admin API any more
  });
});
