// SPDX-License-Identifier: AGPL-3.0-or-later
import Ovh from 'ovh';
import { decrypt } from '../utils/encryption.js';
import prisma from '../config/database.js';

interface OvhCredential {
  endpoint?: string | null;
  appKey?: string | null;
  appSecret?: string | null;
  consumerKey?: string | null;
  name?: string;
}

interface OvhDnsRecord {
  id: number;
  subdomain: string;
  type: string;
  value: string;
  ttl: number;
}

interface CreateDnsRecordParams {
  subdomain: string;
  fieldType: string;
  target: string;
  ttl?: number;
}

interface UpdateDnsRecordParams {
  subdomain: string;
  target: string;
  ttl?: number;
}

interface SyncResult {
  success: boolean;
  created: number;
  updated: number;
  deleted: number;
  errors: Array<{ record: string; error: string }>;
  error?: string;
}

interface DomainWithRecords {
  name: string;
  ovhCredential: OvhCredential;
  records?: Array<{
    id: string;
    subdomain: string;
    type: string;
    value: string;
    ttl: number;
  }>;
}

interface OvhClient {
  requestPromised(method: string, path: string, data?: Record<string, unknown>): Promise<unknown>;
}

/** Lot A — the readable text of an OVH API error: an Error's message, an `{ error, message }` object's message, else its JSON. */
export function ovhErrorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  const msg = (error as { message?: unknown } | null)?.message;
  if (typeof msg === 'string' && msg) return msg;
  try { return JSON.stringify(error); } catch { return String(error); }
}

class OvhService {
  getClient(credential: OvhCredential): OvhClient {
    // Multi-provider L1: the columns are nullable (a Cloudflare credential has none of them).
    if (!credential.appKey || !credential.appSecret || !credential.consumerKey) throw new Error('Not an OVH credential (missing OVH API keys)');
    return new (Ovh as unknown as new (opts: Record<string, string>) => OvhClient)({
      endpoint: credential.endpoint || 'ovh-eu',
      appKey: decrypt(credential.appKey) || '',
      appSecret: decrypt(credential.appSecret) || '',
      consumerKey: decrypt(credential.consumerKey) || ''
    });
  }

  async testConnection(credential: OvhCredential): Promise<{ success: boolean; account?: Record<string, unknown>; error?: string }> {
    try {
      const client = this.getClient(credential);
      // Test with /domain/zone instead of /me to avoid permission issues
      const domains = await client.requestPromised('GET', '/domain/zone') as string[];
      return {
        success: true,
        account: {
          nichandle: credential.name,
          domains: domains.length
        }
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Connection failed'
      };
    }
  }

  async listDomains(credential: OvhCredential): Promise<string[]> {
    try {
      const client = this.getClient(credential);
      const domains = await client.requestPromised('GET', '/domain/zone') as string[];
      return domains;
    } catch (error: unknown) {
      console.error('OVH listDomains error:', error);
      throw new Error('Failed to list domains from OVH');
    }
  }

  async getDnsRecords(credential: OvhCredential, domain: string): Promise<OvhDnsRecord[]> {
    try {
      const client = this.getClient(credential);

      // Get all record IDs
      const recordIds = await client.requestPromised('GET', `/domain/zone/${domain}/record`) as number[];

      // Fetch each record's details
      const records: OvhDnsRecord[] = await Promise.all(
        recordIds.map(async (id: number) => {
          const record = await client.requestPromised('GET', `/domain/zone/${domain}/record/${id}`) as { id: number; subDomain?: string; fieldType: string; target: string; ttl: number };
          return {
            id: record.id,
            subdomain: record.subDomain || '@',
            type: record.fieldType,
            value: record.target,
            ttl: record.ttl
          };
        })
      );

      return records;
    } catch (error: unknown) {
      console.error('OVH getDnsRecords error:', error);
      throw new Error('Failed to get DNS records from OVH');
    }
  }

  async createDnsRecord(credential: OvhCredential, domain: string, { subdomain, fieldType, target, ttl }: CreateDnsRecordParams): Promise<{ id?: number; subDomain?: string; fieldType?: string; target?: string; ttl?: number }> {
    try {
      const client = this.getClient(credential);

      const record = await client.requestPromised('POST', `/domain/zone/${domain}/record`, {
        subDomain: subdomain === '@' ? '' : subdomain,
        fieldType,
        target,
        ttl: ttl || 3600
      }) as { id?: number; subDomain?: string; fieldType?: string; target?: string; ttl?: number };

      // Refresh the zone
      await client.requestPromised('POST', `/domain/zone/${domain}/refresh`);

      return record;
    } catch (error: unknown) {
      console.error('OVH createDnsRecord error:', error);
      throw new Error(`Failed to create DNS record: ${ovhErrorText(error)}`); // lot A: OVH rejects with a plain { error, message } object — never « [object Object] »
    }
  }

  async updateDnsRecord(credential: OvhCredential, domain: string, recordId: number, { subdomain, target, ttl }: UpdateDnsRecordParams): Promise<{ success: boolean }> {
    try {
      const client = this.getClient(credential);

      await client.requestPromised('PUT', `/domain/zone/${domain}/record/${recordId}`, {
        subDomain: subdomain === '@' ? '' : subdomain,
        target,
        ttl
      });

      // Refresh the zone
      await client.requestPromised('POST', `/domain/zone/${domain}/refresh`);

      return { success: true };
    } catch (error: unknown) {
      console.error('OVH updateDnsRecord error:', error);
      throw new Error(`Failed to update DNS record: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async deleteDnsRecord(credential: OvhCredential, domain: string, recordId: number): Promise<{ success: boolean }> {
    try {
      const client = this.getClient(credential);

      await client.requestPromised('DELETE', `/domain/zone/${domain}/record/${recordId}`);

      // Refresh the zone
      await client.requestPromised('POST', `/domain/zone/${domain}/refresh`);

      return { success: true };
    } catch (error: unknown) {
      console.error('OVH deleteDnsRecord error:', error);
      throw new Error(`Failed to delete DNS record: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async syncDomain(domain: DomainWithRecords): Promise<SyncResult> {
    try {
      // Get records from OVH
      const ovhRecords = await this.getDnsRecords(domain.ovhCredential, domain.name);

      // Get local records
      const localRecords = domain.records || [];

      const results: SyncResult = {
        success: true,
        created: 0,
        updated: 0,
        deleted: 0,
        errors: []
      };

      // Map OVH records by subdomain+type
      const ovhRecordMap = new Map<string, OvhDnsRecord>();
      ovhRecords.forEach(r => {
        const key = `${r.subdomain}:${r.type}`;
        ovhRecordMap.set(key, r);
      });

      // Sync local records to OVH
      for (const local of localRecords) {
        const key = `${local.subdomain}:${local.type}`;
        const ovhRecord = ovhRecordMap.get(key);

        try {
          if (!ovhRecord) {
            // Create on OVH
            const created = await this.createDnsRecord(domain.ovhCredential, domain.name, {
              subdomain: local.subdomain,
              fieldType: local.type,
              target: local.value,
              ttl: local.ttl
            });

            await prisma.dnsRecord.update({
              where: { id: local.id },
              data: {
                ovhRecordId: created.id?.toString(),
                status: 'SYNCED'
              }
            });

            results.created++;
          } else if (ovhRecord.value !== local.value || ovhRecord.ttl !== local.ttl) {
            // Update on OVH
            await this.updateDnsRecord(domain.ovhCredential, domain.name, ovhRecord.id, {
              subdomain: local.subdomain,
              target: local.value,
              ttl: local.ttl
            });

            await prisma.dnsRecord.update({
              where: { id: local.id },
              data: {
                ovhRecordId: ovhRecord.id.toString(),
                status: 'SYNCED'
              }
            });

            results.updated++;
          } else {
            // Already synced
            await prisma.dnsRecord.update({
              where: { id: local.id },
              data: {
                ovhRecordId: ovhRecord.id.toString(),
                status: 'SYNCED'
              }
            });
          }
        } catch (error: unknown) {
          results.errors.push({
            record: `${local.subdomain}.${domain.name}`,
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }

      if (results.errors.length > 0) {
        results.success = false;
        results.error = `${results.errors.length} record(s) failed to sync`;
      }

      return results;
    } catch (error: unknown) {
      console.error('OVH syncDomain error:', error);
      return {
        success: false,
        created: 0,
        updated: 0,
        deleted: 0,
        errors: [],
        error: error instanceof Error ? error.message : 'Sync failed'
      };
    }
  }
}

export default new OvhService();
