// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Entry point of the delegation module — loaded by the core's eeRegistry only when
 * DELEGATION_ENABLED=true and the module is part of this edition. It brings the grants API,
 * the edge-metrics route, the hooks the core calls on a CLIENT request, and (lot 4) the DNS-01
 * broker exposed to machine consumers (token + perimeter) with their administration.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import type { DelegationHooks, CertBrokerHooks } from '../../eeRegistry.js';
import grantRoutes from './grantRoutes.js';
import backendGrantRoutes from './backendGrantRoutes.js';
import certConsumerRoutes from './certBroker/consumerAdminRoutes.js';
import certBrokerRoutes from './certBroker/brokerRoutes.js';
import { startBrokerBackground } from './certBroker/brokerBackground.js';
import { dispatcherEnv, identityState } from './certBroker/dispatcherIdentity.js';
import edgeMetricsRoute from './edgeMetricsRoute.js';
import { clientGate } from './clientGate.js';
import { clientAcmeLogs } from './acmeLogFilter.js';
import { redactDeep, clientInstanceList, clientInstance, clientServices, clientRoutes } from './scopeRedact.js';

export const router = Router();
router.use('/', grantRoutes);
router.use('/', backendGrantRoutes); // P1 v2-c: an operator's granted backends (admin)
router.use('/', certConsumerRoutes); // lot 4: the broker consumers (admin)

/** Lot 4: the DNS-01 broker for MACHINE consumers — token-authenticated, mounted before the session routes. */
export const publicRoutes = [{ prefix: '/cert-broker', router: certBrokerRoutes }];
export const startBackground = startBrokerBackground;
/** Lot 5: a Dispatcher terminating TLS gets its certificates over DNS-01 through the broker. */
export const certBroker: CertBrokerHooks = { dispatcherEnv, identityState };

export const protectedMounts = [{ prefix: '/api/traefik', router: edgeMetricsRoute }];

export const delegation: DelegationHooks = {
  gate: clientGate,
  grantedInstances: async (user) => (await prisma.userInstanceGrant.findMany({ where: { userId: user.dbUserId }, select: { traefikId: true } })).map((g) => g.traefikId),
  views: { redactDeep, clientInstanceList, clientInstance, clientServices, clientRoutes },
  clientAcmeLogs,
};
