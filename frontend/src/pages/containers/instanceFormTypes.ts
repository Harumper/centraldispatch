// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TraefikInstance, TraefikRole, WafMode, WafLevel } from '../../types/models';

export interface InstanceFormData {
  name: string;
  description: string;
  role: TraefikRole;
  parentId: string;
  /** UI only (never sent): explicit advanced choice of a dispatcher without a parent Master. */
  standalone: boolean;
  httpPort: number | string;
  httpsPort: number | string;
  dashboardPort: number | string;
  dockerEnabled: boolean;
  dockerExposedByDefault: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
}

export const INITIAL_FORM_DATA: InstanceFormData = {
  name: '',
  description: '',
  // Safe default while instances load: a Master (ContainerNew switches to a dispatcher behind it when one exists).
  role: 'MASTER',
  parentId: '',
  standalone: false,
  httpPort: 80,
  httpsPort: 443,
  dashboardPort: '',
  dockerEnabled: false,
  dockerExposedByDefault: false,
  wafEnabled: false,
  wafMode: 'BLOCK',
  wafLevel: 'MEDIUM',
};

export function instanceToFormData(instance: TraefikInstance): InstanceFormData {
  return {
    name: instance.name,
    description: instance.description || '',
    role: instance.role,
    parentId: instance.parentId || '',
    standalone: instance.role === 'DISPATCHER' && !instance.parentId,
    httpPort: instance.httpPort,
    httpsPort: instance.httpsPort,
    dashboardPort: instance.dashboardPort || '',
    dockerEnabled: instance.dockerEnabled || false,
    dockerExposedByDefault: instance.dockerExposedByDefault || false,
    wafEnabled: instance.wafEnabled || false,
    wafMode: instance.wafMode || 'BLOCK',
    wafLevel: instance.wafLevel || 'MEDIUM',
  };
}
