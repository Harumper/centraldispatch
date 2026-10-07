// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Entry point of the delegation module — loaded by the core's eeRegistry only when
 * DELEGATION_ENABLED=true and the module is part of this edition. It brings the grants API,
 * the edge-metrics route, and the hooks the core calls on a CLIENT request.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import type { DelegationHooks } from '../../eeRegistry.js';
import grantRoutes from './grantRoutes.js';
import edgeMetricsRoute from './edgeMetricsRoute.js';
import { clientGate } from './clientGate.js';
import { clientAcmeLogs } from './acmeLogFilter.js';
import { redactDeep, clientInstanceList, clientInstance, clientServices, clientRoutes } from './scopeRedact.js';

export const router = Router();
router.use('/', grantRoutes);

export const protectedMounts = [{ prefix: '/api/traefik', router: edgeMetricsRoute }];

export const delegation: DelegationHooks = {
  gate: clientGate,
  grantedInstances: async (user) => (await prisma.userInstanceGrant.findMany({ where: { userId: user.dbUserId }, select: { traefikId: true } })).map((g) => g.traefikId),
  views: { redactDeep, clientInstanceList, clientInstance, clientServices, clientRoutes },
  clientAcmeLogs,
};
