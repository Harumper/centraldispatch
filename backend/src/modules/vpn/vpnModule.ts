// SPDX-License-Identifier: AGPL-3.0-or-later
/** Entry point of the opt-in VPN module — imported by index.ts only when VPN_ENABLED=true. */
import { Router } from 'express';
import vpnRoutes from './vpnRoutes.js';
import remoteBackendRoutes from './remoteBackendRoutes.js';
import machineService from './machineService.js';

export const router = Router();
router.use('/backends', remoteBackendRoutes);
router.use('/', vpnRoutes);

/** Background work of the module: VPN presence → reachability of the remote backends. */
export function startBackground(): void {
  machineService.startSweep();
  console.log('[VPN] Module enabled — remote backend presence sweep started.');
}
