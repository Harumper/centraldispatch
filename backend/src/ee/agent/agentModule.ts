// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Entry point of the agent-port module — imported by index.ts only when AGENT_ENABLED=true. Retrait de
 * l'agent (lot 3): no backend cert agent any more — no admin API (its router is empty) and no `certAgent`
 * hook (certAgentHooks() stays null: the socle's two call sites are inert). What is left serves the standby
 * hosts of multi-host HA only (registration + channel + mirror), until that goes too (lot 4).
 */
import { Router } from 'express';
import { startStandbySync } from '../masterHa/standby/standbySync.js';
import { startAgentServer } from './agentServer.js';
import { sweepRegistrations } from './registrationService.js';

export const router = Router();

export function startBackground(): void {
  startAgentServer().catch((e) => console.error('[Agent] agent port not started:', (e as Error).message));
  setInterval(() => { sweepRegistrations().catch(() => {}); }, 60_000).unref();
  startStandbySync(); // étape 5: data-plane mirror of the Masters' standby hosts
  console.log('[Agent] Module enabled (standby hosts only).');
}
