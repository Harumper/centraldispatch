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
  staticConfig: any;
  dynamicConfig: any;
  entryPoints: any[];
  domains: Array<{ name: string; routes: number }>;
}
