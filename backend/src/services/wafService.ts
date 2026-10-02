// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF Service - NGINX + ModSecurity v3 + OWASP CRS
 *
 * Facade that delegates to:
 * - waf/wafContainerOps.ts for deploy, undeploy, redeploy, updateExclusions
 * - waf/wafStatusOps.ts for getStatus, getLogs, getExclusions, listContainers
 * - waf/wafConfigGenerator.ts for low-level config generation
 */

import {
  deploy,
  undeploy,
  redeploy,
  updateExclusions,
} from './waf/wafContainerOps.js';
import type { WafDeployResult, WafUndeployResult, WafRedeployResult } from './waf/wafContainerOps.js';

import {
  getExclusions,
  getExclusionPresets,
  getStatus,
  getLogs,
  listContainers,
  getRoutesForDispatcher,
} from './waf/wafStatusOps.js';
import type { WafExclusionsResult, WafStatus, WafLogsResult, WafContainerInfo } from './waf/wafStatusOps.js';

import type { WafExclusion } from '../types/index.js';

class WafService {
  async deploy(dispatcherId: string): Promise<WafDeployResult> {
    return deploy(dispatcherId);
  }

  async undeploy(dispatcherId: string, opts: { force?: boolean } = {}): Promise<WafUndeployResult> {
    return undeploy(dispatcherId, opts);
  }

  async redeploy(dispatcherId: string): Promise<WafRedeployResult> {
    return redeploy(dispatcherId);
  }

  async updateExclusions(dispatcherId: string, exclusions: WafExclusion[]): Promise<WafRedeployResult & { message?: string }> {
    return updateExclusions(dispatcherId, exclusions);
  }

  async getExclusions(dispatcherId: string): Promise<WafExclusionsResult> {
    return getExclusions(dispatcherId);
  }

  getExclusionPresets(): ReturnType<typeof getExclusionPresets> {
    return getExclusionPresets();
  }

  async getStatus(dispatcherId: string): Promise<WafStatus> {
    return getStatus(dispatcherId);
  }

  async getLogs(dispatcherId: string, lines: number = 100): Promise<WafLogsResult> {
    return getLogs(dispatcherId, lines);
  }

  async getRoutesForDispatcher(dispatcherId: string): ReturnType<typeof getRoutesForDispatcher> {
    return getRoutesForDispatcher(dispatcherId);
  }

  async listContainers(): Promise<WafContainerInfo[]> {
    return listContainers();
  }
}

export default new WafService();
