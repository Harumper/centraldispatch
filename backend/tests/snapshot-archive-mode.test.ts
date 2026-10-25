// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * F3 — a snapshot archive is 0640 whatever the process umask (owner read-write, the directory's group — cd-backups,
 * inherited through its setgid bit — read, nobody else). Only the archive: nothing global (umask) is changed.
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.unstable_mockModule('../src/services/snapshot/snapshotCollector.js', () => ({
  collectSnapshot: async () => ({ payload: { version: 3, timestamp: new Date().toISOString() }, stats: {}, instances: [] }),
}));
const { createSnapshot, ARCHIVE_MODE } = await import('../src/services/snapshot/snapshotCreator.js');

let dir = ''; let umask = 0;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-mode-')); umask = process.umask(0o002); }); // a permissive umask
afterAll(() => { process.umask(umask); fs.rmSync(dir, { recursive: true, force: true }); });

describe('snapshot archive mode', () => {
  it('created archive → 0640 (never readable by others), the process umask left as it was', async () => {
    const { path: archive } = await createSnapshot(dir, { level: 'config', source: 'manual' } as never);
    expect(fs.statSync(archive).mode & 0o777).toBe(0o640);
    expect(ARCHIVE_MODE).toBe(0o640);
    expect(process.umask()).toBe(0o002);
  });
});
