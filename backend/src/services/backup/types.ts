export interface BackupStats {
  instances: number;
  domains: number;
  routes: number;
  services?: number;
}

export interface BackupResult {
  success: boolean;
  path: string;
  timestamp: string;
  stats: BackupStats;
}

export interface BackupData {
  timestamp: string;
  version: string;
  instances: Array<Record<string, unknown>>;
  domains: Array<Record<string, unknown>>;
  routes: Array<Record<string, unknown>>;
  services: Array<Record<string, unknown>>;
  middlewarePresets: Array<Record<string, unknown>>;
}

export interface BackupListItem {
  name: string;
  path: string;
  timestamp: string;
  size: number;
  stats: BackupStats;
}

export interface InstanceExport {
  name: string;
  containerName: string;
  staticConfig: unknown;
  dynamicConfig: unknown;
  entryPoints: Array<{
    id: string;
    traefikId: string;
    name: string;
    port: number;
    transport: string;
    routingMode: string;
    tlsEnabled: boolean;
    certResolver: string | null;
    proxyProtocol: boolean;
    forwardedHeaders: boolean;
    description: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  domains: Array<{ name: string; routes: number }>;
}
