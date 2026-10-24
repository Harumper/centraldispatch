// SPDX-License-Identifier: AGPL-3.0-or-later
/** Containment lot D3 — the uid:gid the API process runs as (the image's entrypoint drops to 2000 with su-exec). */
import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { processUser, processGid } from '../src/services/runtimeUser.js';

afterEach(() => jest.restoreAllMocks());
const as = (uid: number, gid: number) => { jest.spyOn(process, 'getuid').mockReturnValue(uid); jest.spyOn(process, 'getgid').mockReturnValue(gid); };

describe('processUser / processGid', () => {
  it('non-root → "uid:gid" and its gid', () => { as(2000, 2000); expect([processUser(), processGid()]).toEqual(['2000:2000', 2000]); });
  it('root (the dev image) → null: the derived specs stay as before', () => { as(0, 0); expect([processUser(), processGid()]).toEqual([null, null]); });
});
