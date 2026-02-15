// ===========================================
// DNS Service Shared Types
// ===========================================

export interface DnsApiResponse {
  status: string;
  token?: string;
  errorMessage?: string;
  response?: Record<string, any>;
  [key: string]: unknown;
}

export interface DnsRecord {
  subdomain?: string;
  type?: string;
  value: string;
  ttl?: number;
  priority?: number;
}

export interface DeleteRecordParams {
  subdomain?: string;
  type?: string;
  value: string;
}

export interface SetupLocalDomainResult {
  zone: string;
  subdomain: string;
  serverIp: string;
  success: boolean;
}

export interface DnsStatus {
  online: boolean;
  stats?: Record<string, any>;
  error?: string;
  serverIp: string;
  localSuffixes: string[];
}

export interface DnsApiClient {
  apiRequest(endpoint: string, params?: Record<string, any>): Promise<DnsApiResponse>;
}
