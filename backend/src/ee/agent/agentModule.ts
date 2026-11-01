// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Entry point of the opt-in backend cert agent module (lot 6) — imported by index.ts only when
 * AGENT_ENABLED=true. Admin API under /api/agent; the agents themselves dial the dedicated mTLS
 * port (agentServer.ts), started in the background.
 */
import { Router } from 'express';
import agentAdminRoutes from './agentAdminRoutes.js';
import agentOpsRoutes from './agentOpsRoutes.js';
import passthroughRoutes from './passthroughRoutes.js';
import { pushCertificates, startCentralTick } from './centralService.js';
import { startHousekeeping } from './agentHousekeeping.js';
import type { CertAgentHooks } from '../../eeRegistry.js';
import { startStandbySync } from '../masterHa/standby/standbySync.js';
import { startAgentServer } from './agentServer.js';
import { sweepRegistrations } from './registrationService.js';

export const router = Router();
router.use('/', agentAdminRoutes);
router.use('/', agentOpsRoutes);
router.use('/', passthroughRoutes); // lot passthrough P2: a host's public TLS ended by its backend

/** Lot 6b: a CENTRAL certificate of an agent was stored by the socle (issuance or renewal) → push it. */
export const certAgent: CertAgentHooks = { certificateStored: async (consumerId) => { await pushCertificates(consumerId); } };

export function startBackground(): void {
  startAgentServer().catch((e) => console.error('[Agent] agent port not started:', (e as Error).message));
  setInterval(() => { sweepRegistrations().catch(() => {}); }, 60_000).unref();
  startCentralTick();
  startHousekeeping(); // lot C3: update orders without an answer expire
  startStandbySync(); // étape 5: data-plane mirror of the Masters' standby hosts
  console.log('[Agent] Module enabled.');
}
