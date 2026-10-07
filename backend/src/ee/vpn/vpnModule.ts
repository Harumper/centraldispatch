// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Entry point of the opt-in VPN module — imported by index.ts only when VPN_ENABLED=true. */
import { Router } from 'express';
import vpnRoutes from './vpnRoutes.js';
import remoteBackendRoutes from './remoteBackendRoutes.js';
import machineService from './machineService.js';
import { createEnrollRouter } from './enrollRoutes.js';
import throwaway from './throwawayService.js';
import { startPhase2Server } from './phase2Server.js';

export const router = Router();
router.use('/backends', remoteBackendRoutes);
router.use('/', vpnRoutes);

/** The just-in-time enrollment endpoint: public, but silent (404) outside a live window. */
export const publicRoutes = [{ prefix: '/enroll', router: createEnrollRouter() }];

/** Background work of the module: VPN presence → reachability of the remote backends. */
export function startBackground(): void {
  machineService.startSweep();
  throwaway.startSweep();
  startPhase2Server().catch((e) => console.error('[VPN] Phase-2 enrollment service not started:', (e as Error).message));
  console.log('[VPN] Module enabled — remote backend presence sweep started.');
}
