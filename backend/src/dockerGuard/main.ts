// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard entry point (containment lot E2) — `node dist/dockerGuard/main.js`, its own container (the API's image):
 * non-root, no capability, no Docker socket. Listens on GUARD_PORT (2375) for the API, forwards to GUARD_UPSTREAM (the
 * tecnativa socket proxy, on a network only the guard shares). GUARD_MODE: `audit` (default — journals, never blocks)
 * or `enforce` (answers a refused call 403). The switch to enforce is an operator decision, after reading the audit.
 */
import { createGuard, type GuardMode } from './proxy.js';
import { endpointPolicy } from './policy.js';

const mode: GuardMode = process.env.GUARD_MODE === 'enforce' ? 'enforce' : 'audit';
const upstream = new URL((process.env.GUARD_UPSTREAM || 'tcp://dockerproxy:2375').replace(/^tcp:/, 'http:'));
const port = Number(process.env.GUARD_PORT || 2375);

const server = createGuard({ upstream: { host: upstream.hostname, port: Number(upstream.port || 2375) }, mode, policy: endpointPolicy });
server.listen(port, '0.0.0.0', () => console.log(`[DockerGuard] listening on :${port} → ${upstream.hostname}:${upstream.port || 2375} — mode ${mode}`));
const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop); process.on('SIGINT', stop);
