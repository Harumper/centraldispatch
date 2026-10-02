// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// DNS Service Shared Types
// ===========================================

export interface DnsApiResponse {
  status: string;
  token?: string;
  errorMessage?: string;
  response?: Record<string, unknown>;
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
  stats?: Record<string, unknown>;
  error?: string;
  serverIp: string;
  localSuffixes: string[];
}

export interface DnsApiClient {
  apiRequest(endpoint: string, params?: Record<string, string | number | boolean>): Promise<DnsApiResponse>;
}
