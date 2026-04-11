import type { TraefikInstance, TraefikRole, WafMode, WafLevel } from '../../types/models';

export interface InstanceFormData {
  name: string;
  description: string;
  role: TraefikRole;
  parentId: string;
  httpPort: number | string;
  httpsPort: number | string;
  dashboardPort: number | string;
  dockerEnabled: boolean;
  dockerNetwork: string;
  dockerExposedByDefault: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
}

export const INITIAL_FORM_DATA: InstanceFormData = {
  name: '',
  description: '',
  role: 'DISPATCHER',
  parentId: '',
  httpPort: 80,
  httpsPort: 443,
  dashboardPort: '',
  dockerEnabled: false,
  dockerNetwork: '',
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
    httpPort: instance.httpPort,
    httpsPort: instance.httpsPort,
    dashboardPort: instance.dashboardPort || '',
    dockerEnabled: instance.dockerEnabled || false,
    dockerNetwork: instance.dockerNetwork || '',
    dockerExposedByDefault: instance.dockerExposedByDefault || false,
    wafEnabled: instance.wafEnabled || false,
    wafMode: instance.wafMode || 'BLOCK',
    wafLevel: instance.wafLevel || 'MEDIUM',
  };
}
