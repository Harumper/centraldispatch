// SPDX-License-Identifier: AGPL-3.0-or-later
/** Entry point of the opt-in VPN module — imported by index.ts only when VPN_ENABLED=true. */
import { Router } from 'express';
import vpnRoutes from './vpnRoutes.js';
import machineRoutes from './machineRoutes.js';
import offlanBackendRoutes from './offlanBackendRoutes.js';
import machineService from './machineService.js';

export const router = Router();
router.use('/machines', machineRoutes);
router.use('/backends', offlanBackendRoutes);
router.use('/', vpnRoutes);

/** Background work of the module: detect machines joining the VPN. */
export function startBackground(): void {
  machineService.startSweep();
  console.log('[VPN] Module enabled — machine presence sweep started.');
}
