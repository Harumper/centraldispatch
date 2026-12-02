// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Entry point of the Master HA module (one machine, lot 3 — docs/certificate-engine.md), loaded by the
 * core's eeRegistry when this edition carries it. It registers the hooks the core calls at its touch
 * points (ports, static config, deploy, networks, delete, rolling). Inert until enabled by its CLI
 * (masterHaCli.ts): with masterReplicas = 1 every hook behaves as a single Master. Lot UI-4c: its router
 * reads the HA state and carries the explicit edge recreate (haRoutes.ts), under /api/master-ha.
 */
import type { MasterHaHooks } from '../../eeRegistry.js';
import { isReplicaOf } from './haTopology.js';
import { applyHaStatic } from './haStatic.js';
import { withHaPorts, reconcileMasterHa, attachReplicas, detachReplicas, teardownMasterHa } from './haReconcile.js';
import { haSwap } from './rolling.js';
import type { HaSettings } from './haTopology.js';

export { haRouter as router } from './haRoutes.js';

export const masterHa: MasterHaHooks = {
  withHaPorts: (instance, settings) => withHaPorts(instance, settings as HaSettings),
  applyHaStatic: (config, instance, settings) => applyHaStatic(config as never, instance, settings as HaSettings) as typeof config,
  isReplicaOf,
  reconcile: reconcileMasterHa,
  repairMaster: async (master) => (await import('./haRepair.js')).repairMaster(master),
  attachReplicas,
  detachReplicas,
  teardown: teardownMasterHa,
  haSwap,
};
