// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Entry point of the opt-in backend cert agent module (lot 6) — imported by index.ts only when
 * AGENT_ENABLED=true. Admin API under /api/agent; the agents themselves dial the dedicated mTLS
 * port (agentServer.ts), started in the background.
 */
import { Router } from 'express';
import agentAdminRoutes from './agentAdminRoutes.js';
import { startAgentServer } from './agentServer.js';
import { sweepRegistrations } from './registrationService.js';

export const router = Router();
router.use('/', agentAdminRoutes);

export function startBackground(): void {
  startAgentServer().catch((e) => console.error('[Agent] agent port not started:', (e as Error).message));
  setInterval(() => { sweepRegistrations().catch(() => {}); }, 60_000).unref();
  console.log('[Agent] Module enabled.');
}
