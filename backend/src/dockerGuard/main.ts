// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard entry point (containment lot E2) — `node dist/dockerGuard/main.js`, its own container (the API's image):
 * non-root, no capability, no Docker socket. Listens on GUARD_PORT (2375) for the API, forwards to GUARD_UPSTREAM (the
 * tecnativa socket proxy, on a network only the guard shares). GUARD_MODE: `audit` (default — journals, never blocks)
 * or `enforce` (answers a refused call 403). The switch to enforce is an operator decision, after reading the audit.
 */
import http from 'node:http';
import { createGuard, type GuardMode } from './proxy.js';
import { buildPolicy } from './policy.js';
import { loadConfig } from './config.js';
import type { ContainerView } from './runtimePolicy.js';

const mode: GuardMode = process.env.GUARD_MODE === 'enforce' ? 'enforce' : 'audit';
const upstream = new URL((process.env.GUARD_UPSTREAM || 'tcp://dockerproxy:2375').replace(/^tcp:/, 'http:'));
const port = Number(process.env.GUARD_PORT || 2375);

const up = { host: upstream.hostname, port: Number(upstream.port || 2375) };
const cfg = loadConfig();

/** The target of an exec / a network connect, read from Docker through the socket proxy (null: unknown). */
const inspect = (id: string): Promise<ContainerView | null> => new Promise((resolve) => {
  http.get({ ...up, path: `/containers/${encodeURIComponent(id)}/json` }, (res) => {
    let raw = ''; res.on('data', (c) => { raw += c; });
    res.on('end', () => { try { resolve(res.statusCode === 200 ? JSON.parse(raw) as ContainerView : null); } catch { resolve(null); } });
  }).on('error', () => resolve(null));
});

const server = createGuard({ upstream: up, mode, policy: buildPolicy(cfg, inspect) });
server.listen(port, '0.0.0.0', () => console.log(`[DockerGuard] listening on :${port} → ${up.host}:${up.port} — mode ${mode}, ${cfg.bindRoots.length} bind root(s)${cfg.dev ? ', dev profile' : ''}`));
const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop); process.on('SIGINT', stop);
