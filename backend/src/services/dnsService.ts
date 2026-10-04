// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * DNS Service - Technitium DNS Server Integration (Facade)
 * Manages local DNS zones and records for internal routing.
 * Delegates record operations and local domain management to submodules.
 */

import type {
  DnsApiResponse,
  DnsApiClient,
  DnsRecord,
  DeleteRecordParams,
  SetupLocalDomainResult,
  DnsStatus
} from './dns/types.js';
import {
  listZones as _listZones,
  createZone as _createZone,
  deleteZone as _deleteZone,
  getRecords as _getRecords,
  getAllRecords as _getAllRecords,
  addRecord as _addRecord,
  deleteRecord as _deleteRecord
} from './dns/recordManager.js';
import {
  setupLocalDomain as _setupLocalDomain,
  removeLocalDomain as _removeLocalDomain
} from './dns/localDomainManager.js';
import { getSettings } from './appSettingsService.js';
import { isLocalSuffixName, getLocalSuffixes } from './dns/localSuffixes.js';

const DNS_SERVER_URL: string = process.env.DNS_SERVER_URL || 'http://localhost:5380';
const DNS_ADMIN_PASSWORD: string = process.env.DNS_ADMIN_PASSWORD || 'admin';
const DNS_SERVER_IP: string = process.env.DNS_SERVER_IP || '127.0.0.1';

/** Target of the local wildcard: configured Traefik LAN IP, else the legacy DNS server IP. */
export async function resolveLocalDnsTargetIp(): Promise<string> {
  try {
    const settings = await getSettings();
    return settings.localDnsTargetIp || DNS_SERVER_IP;
  } catch {
    return DNS_SERVER_IP;
  }
}


class DnsService implements DnsApiClient {
  private token: string | null;
  private tokenExpiry: number | null;

  constructor() {
    this.token = null;
    this.tokenExpiry = null;
  }

  /**
   * Check if a domain has a configured local suffix (AppSettings.dnsLocalSuffixes, S6).
   */
  isLocalDomain(domain: string): boolean {
    return isLocalSuffixName(domain);
  }

  /**
   * Get auth token from Technitium
   */
  async getToken(): Promise<string> {
    if (this.token && this.tokenExpiry && Date.now() < this.tokenExpiry) {
      return this.token;
    }

    try {
      // POST body (verified: Technitium accepts form-encoded credentials) — the password
      // must not travel in the query string, where the DNS server's access logs keep it.
      const response = await fetch(`${DNS_SERVER_URL}/api/user/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ user: 'admin', pass: DNS_ADMIN_PASSWORD, includeInfo: 'false' }),
        signal: AbortSignal.timeout(10000),
      });

      const data: DnsApiResponse = await response.json() as DnsApiResponse;

      if (data.status === 'ok') {
        this.token = data.token!;
        // Token valid for 30 minutes, refresh after 25
        this.tokenExpiry = Date.now() + 25 * 60 * 1000;
        return this.token;
      } else {
        throw new Error(data.errorMessage || 'Failed to authenticate with DNS server');
      }
    } catch (error: unknown) {
      console.error('DNS Auth error:', error);
      throw error;
    }
  }

  /**
   * Make authenticated API request to Technitium
   */
  async apiRequest(endpoint: string, params: Record<string, string | number | boolean> = {}): Promise<DnsApiResponse> {
    const token = await this.getToken();
    const url = new URL(`${DNS_SERVER_URL}${endpoint}`);
    url.searchParams.set('token', token);

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    });

    const response = await fetch(url.toString(), { method: 'GET', signal: AbortSignal.timeout(10000) });
    const data: DnsApiResponse = await response.json() as DnsApiResponse;

    if (data.status !== 'ok') {
      throw new Error(data.errorMessage || `DNS API error: ${endpoint}`);
    }

    return data;
  }

  // --- Delegated record operations ---

  async listZones(): Promise<Record<string, unknown>[]> {
    return _listZones(this);
  }

  async createZone(domain: string): Promise<DnsApiResponse> {
    return _createZone(this, domain);
  }

  async deleteZone(domain: string): Promise<boolean> {
    return _deleteZone(this, domain);
  }

  async getRecords(zone: string, subdomain: string = '@'): Promise<Record<string, unknown>[]> {
    return _getRecords(this, zone, subdomain);
  }

  async getAllRecords(zone: string): Promise<Record<string, unknown>[]> {
    return _getAllRecords(this, zone);
  }

  async addRecord(zone: string, record: DnsRecord): Promise<DnsApiResponse> {
    return _addRecord(this, zone, record);
  }

  async deleteRecord(zone: string, params: DeleteRecordParams): Promise<boolean> {
    return _deleteRecord(this, zone, params);
  }

  // --- Delegated local domain operations ---

  /**
   * Split-DNS S2: without an explicit IP, the wildcard points at the configured
   * Traefik LAN IP (settings.localDnsTargetIp); legacy fallback DNS_SERVER_IP.
   */
  async setupLocalDomain(domain: string, serverIp?: string): Promise<SetupLocalDomainResult> {
    return _setupLocalDomain(this, domain, serverIp || await resolveLocalDnsTargetIp());
  }

  async removeLocalDomain(domain: string): Promise<{ success: boolean }> {
    return _removeLocalDomain(this, domain);
  }

  // --- Status and settings (kept inline — small) ---

  async getStatus(): Promise<DnsStatus> {
    try {
      const token = await this.getToken();
      const response = await fetch(`${DNS_SERVER_URL}/api/dashboard/stats/get?token=${token}&type=LastHour`, {
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json() as DnsApiResponse;

      return {
        online: data.status === 'ok',
        stats: (data.response?.stats as Record<string, unknown>) || {},
        serverIp: DNS_SERVER_IP,
        localSuffixes: getLocalSuffixes()
      };
    } catch (error: unknown) {
      return {
        online: false,
        error: error instanceof Error ? error.message : String(error),
        serverIp: DNS_SERVER_IP,
        localSuffixes: getLocalSuffixes()
      };
    }
  }

  async setForwarders(forwarders: string[] = ['8.8.8.8', '1.1.1.1']): Promise<DnsApiResponse> {
    const data = await this.apiRequest('/api/settings/set', {
      forwarders: forwarders.join(','),
      forwarderProtocol: 'Udp'
    });
    return data;
  }

  async getSettings(): Promise<Record<string, unknown> | undefined> {
    const data = await this.apiRequest('/api/settings/get');
    return data.response;
  }
}

// Export singleton instance
const dnsService = new DnsService();
export default dnsService;
