// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — targeted, crash-safe challenge-TXT lifecycle (makeOvhTxtPort).
 *
 * Proves:
 *  - C1 create: the value is persisted (remember) BEFORE the OVH POST (createTxt);
 *  - cleanup deletes by EXACT value then forgets → a crash orphan (value tracked,
 *    from a prior run) IS recovered, while a third-party record ("acme" placeholder)
 *    and any concurrent challenge (values NOT in the store) SURVIVE — no name-wide wipe;
 *  - C1/C2: a transient OVH delete error KEEPS the value tracked (forget only on success).
 */
import { describe, it, expect } from '@jest/globals';
import { makeOvhTxtPort, type OvhLowLevelOps } from '../src/services/acme/ovhTxtPort.js';
import type { ChallengeStore } from '../src/services/acme/challengeStore.js';

function fakeStore(initial: string[] = [], calls?: string[]): ChallengeStore & { values: Set<string> } {
  const values = new Set<string>(initial);
  return {
    values,
    async remember(v) { calls?.push(`remember(${v})`); values.add(v); },
    async forget(v) { values.delete(v); },
    async list() { return [...values]; },
  };
}

function fakeOps(opts: { failDeleteFor?: string } = {}, calls?: string[]) {
  const deletedValues: string[] = [];
  let next = 1;
  const ops: OvhLowLevelOps = {
    async createTxt(v) { calls?.push(`createTxt(${v})`); return next++; },
    async deleteByValue(v) {
      if (opts.failDeleteFor === v) throw new Error('transient OVH error');
      deletedValues.push(v);
    },
  };
  return { ops, deletedValues };
}

describe('makeOvhTxtPort — crash-safe, targeted cleanup', () => {
  it('C1: remember(value) happens BEFORE the OVH POST for each value', async () => {
    const calls: string[] = [];
    const store = fakeStore([], calls);
    const { ops } = fakeOps({}, calls);
    const { ids } = await makeOvhTxtPort(ops, store).createChallengeTxt(['v1', 'v2']);
    expect(ids).toEqual([1, 2]);
    expect(calls).toEqual(['remember(v1)', 'createTxt(v1)', 'remember(v2)', 'createTxt(v2)']);
    expect([...store.values].sort()).toEqual(['v1', 'v2']);
  });

  it('cleanup deletes tracked values by exact value, then forgets them', async () => {
    const store = fakeStore(['v1', 'v2']);
    const { ops, deletedValues } = fakeOps();
    await makeOvhTxtPort(ops, store).cleanup();
    expect(deletedValues.sort()).toEqual(['v1', 'v2']);
    expect([...store.values]).toEqual([]);
  });

  it('crash orphan recovered; third-party "acme" placeholder + concurrent challenge SURVIVE', async () => {
    // Store holds an orphan value from a crashed prior run. A third-party TXT ("acme"
    // placeholder) and a concurrent renewal's key-auth exist in the zone but are NOT
    // in our store → deleteByValue is never called for them (cleanup only lists OUR values).
    const store = fakeStore(['orphan-keyauth-from-crash']);
    const { ops, deletedValues } = fakeOps();
    await makeOvhTxtPort(ops, store).cleanup();
    expect(deletedValues).toEqual(['orphan-keyauth-from-crash']);
    expect(deletedValues).not.toContain('acme');                 // placeholder untouched
    expect(deletedValues).not.toContain('someone-elses-keyauth'); // concurrent challenge untouched
    expect([...store.values]).toEqual([]);
  });

  it('C1/C2: a transient delete error KEEPS the value tracked for a retry', async () => {
    const store = fakeStore(['v-fails']);
    const { ops } = fakeOps({ failDeleteFor: 'v-fails' });
    await expect(makeOvhTxtPort(ops, store).cleanup()).rejects.toThrow('transient OVH error');
    expect([...store.values]).toEqual(['v-fails']); // NOT forgotten → next run retries
  });
});
