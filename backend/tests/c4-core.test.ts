// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C4 (core): a content router always outranks the error-page catch-all (-1000) — the schema
 * refuses -1000 and a stored -1000 is generated at -999.
 */
import { describe, it, expect } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { CATCH_ALL_PRIORITY } from '../src/services/traefik/errorPagesConfig.js';
import { MASTER, GLOBAL_SETTINGS, MIDDLEWARE_PRESETS } from './fixtures/acmeBaseline.js';

import { CreateRouteSchema } from '../src/schemas/route.js';

describe('lot C4 — no tie with the error-page catch-all', () => {
  it('a stored priority of -1000 is generated just above the catch-all', () => {
    const lab = MASTER.children[0];
    const dispatcher = { ...lab, id: 'lab-id', role: 'DISPATCHER', parentId: 'master-id', parent: { containerName: 'traefik-master' }, children: [], config: null, entryPoints: [],
      domains: [{ ...lab.domains[0], routes: lab.domains[0].routes.map((r: Record<string, unknown>) => ({ ...r, priority: -1000 })) }] };
    const routers = (generateDynamicConfig(dispatcher as never, { globalSettings: GLOBAL_SETTINGS, middlewarePresets: MIDDLEWARE_PRESETS } as never) as unknown as { http: { routers: Record<string, { priority?: number }> } }).http.routers;
    expect(routers['router-pve-22222222'].priority).toBe(CATCH_ALL_PRIORITY + 1);
  });
  it('the schema refuses -1000 (accepts -999)', () => {
    const priority = CreateRouteSchema.shape.priority;
    expect([priority.safeParse(-1000).success, priority.safeParse(-999).success]).toEqual([false, true]);
  });
});
