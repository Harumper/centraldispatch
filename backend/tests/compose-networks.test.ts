// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Containment — who reaches whom, pinned on the compose files themselves (dev and prod alike):
 *  - lot D2: the Docker proxy is on its own network, shared with the API ONLY (not postgres, not cd-certs, not ui / dns);
 *  - lot A: nginx and Technitium never share a network with the Docker proxy;
 *  - lot D1: net-data still sorts first among the API's networks (the cert-manager's fallback).
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, existsSync } from 'fs';
import yaml from 'js-yaml';

type Compose = { services: Record<string, { networks?: string[] | Record<string, unknown> }> };
/** The compose files live at the repository root (CI checks out the whole repo; the dev API container only mounts backend/). */
const ROOT = process.env.REPO_ROOT ?? new URL('../../', import.meta.url).pathname;
const FILES = [['docker-compose.prod.yml', 'api'], ['docker-compose.yml', 'backend']] as const;
const nets = (c: Compose, s: string) => { const n = c.services[s]?.networks ?? []; return Array.isArray(n) ? n : Object.keys(n); };

(existsSync(`${ROOT}/docker-compose.prod.yml`) ? describe : describe.skip)('compose networks — Docker proxy isolation', () => {
  for (const [file, api] of FILES) {
    const c = () => yaml.load(readFileSync(`${ROOT}/${file}`, 'utf8')) as Compose;
    it(`${file}: dockerproxy on traefik_manager_net_docker ONLY, and only the API shares it`, () => {
      expect(nets(c(), 'dockerproxy')).toEqual(['traefik_manager_net_docker']);
      const sharing = Object.keys(c().services).filter((s) => s !== 'dockerproxy' && nets(c(), s).includes('traefik_manager_net_docker'));
      expect(sharing).toEqual([api]);
    });
    it(`${file}: net-data sorts first among the API's networks`, () => {
      const n = nets(c(), api);
      expect([...n].sort()[0]).toBe('traefik_manager_net');
    });
  }
});
