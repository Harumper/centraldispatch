// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Containment lot E3 — the Master HA edge, as CentralDispatch builds it for a non-root API, passes the Docker guard's content policy. */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReasons, type CreateBody } from '../../src/dockerGuard/createPolicy.js';
import { loadConfig } from '../../src/dockerGuard/config.js';
import { buildEdgeSpec } from '../../src/ee/masterHa/edge.js';
import { HOST_CONFIG_PATH } from '../../src/services/traefik/dockerClient.js';

let tmp = '';
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-edge-')); fs.mkdirSync(path.join(tmp, 'traefik-main-edge/run'), { recursive: true }); });
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('HA edge vs the Docker guard', () => {
  it('non-root API → 99:2000, NET_BIND_SERVICE, its two binds: nothing refused; a root API (dev) → no User: journalled', async () => {
    const cfg = loadConfig({ GUARD_BIND_ROOTS: `${HOST_CONFIG_PATH}=${tmp}` });
    const u = jest.spyOn(process, 'getuid').mockReturnValue(2000); const g = jest.spyOn(process, 'getgid').mockReturnValue(2000);
    const nonRoot = buildEdgeSpec('traefik-main', [{ name: 'web', port: 80 }]);
    u.mockReturnValue(0); g.mockReturnValue(0);
    const root = buildEdgeSpec('traefik-main', [{ name: 'web', port: 80 }]);
    u.mockRestore(); g.mockRestore();
    expect(await createReasons(nonRoot as CreateBody, cfg)).toEqual([]);
    expect(await createReasons(root as CreateBody, cfg)).toEqual(['User missing (the image default may be root)']);
  });
});
