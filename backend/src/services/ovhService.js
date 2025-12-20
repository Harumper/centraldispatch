import Ovh from 'ovh';
import { decrypt } from '../utils/encryption.js';
import prisma from '../config/database.js';

class OvhService {
  getClient(credential) {
    return new Ovh({
      endpoint: credential.endpoint || 'ovh-eu',
      appKey: decrypt(credential.appKey),
      appSecret: decrypt(credential.appSecret),
      consumerKey: decrypt(credential.consumerKey)
    });
  }

  async testConnection(credential) {
    try {
      const client = this.getClient(credential);
      // Test with /domain/zone instead of /me to avoid permission issues
      const domains = await client.requestPromised('GET', '/domain/zone');
      return {
        success: true,
        account: {
          nichandle: credential.name,
          domains: domains.length
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Connection failed'
      };
    }
  }

  async listDomains(credential) {
    try {
      const client = this.getClient(credential);
      const domains = await client.requestPromised('GET', '/domain/zone');
      return domains;
    } catch (error) {
      console.error('OVH listDomains error:', error);
      throw new Error('Failed to list domains from OVH');
    }
  }

  async getDnsRecords(credential, domain) {
    try {
      const client = this.getClient(credential);

      // Get all record IDs
      const recordIds = await client.requestPromised('GET', `/domain/zone/${domain}/record`);

      // Fetch each record's details
      const records = await Promise.all(
        recordIds.map(async (id) => {
          const record = await client.requestPromised('GET', `/domain/zone/${domain}/record/${id}`);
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
    } catch (error) {
      console.error('OVH getDnsRecords error:', error);
      throw new Error('Failed to get DNS records from OVH');
    }
  }

  async createDnsRecord(credential, domain, { subdomain, fieldType, target, ttl }) {
    try {
      const client = this.getClient(credential);

      const record = await client.requestPromised('POST', `/domain/zone/${domain}/record`, {
        subDomain: subdomain === '@' ? '' : subdomain,
        fieldType,
        target,
        ttl: ttl || 3600
      });

      // Refresh the zone
      await client.requestPromised('POST', `/domain/zone/${domain}/refresh`);

      return record;
    } catch (error) {
      console.error('OVH createDnsRecord error:', error);
      throw new Error(`Failed to create DNS record: ${error.message}`);
    }
  }

  async updateDnsRecord(credential, domain, recordId, { subdomain, target, ttl }) {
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
    } catch (error) {
      console.error('OVH updateDnsRecord error:', error);
      throw new Error(`Failed to update DNS record: ${error.message}`);
    }
  }

  async deleteDnsRecord(credential, domain, recordId) {
    try {
      const client = this.getClient(credential);

      await client.requestPromised('DELETE', `/domain/zone/${domain}/record/${recordId}`);

      // Refresh the zone
      await client.requestPromised('POST', `/domain/zone/${domain}/refresh`);

      return { success: true };
    } catch (error) {
      console.error('OVH deleteDnsRecord error:', error);
      throw new Error(`Failed to delete DNS record: ${error.message}`);
    }
  }

  async syncDomain(domain) {
    try {
      const client = this.getClient(domain.ovhCredential);

      // Get records from OVH
      const ovhRecords = await this.getDnsRecords(domain.ovhCredential, domain.name);

      // Get local records
      const localRecords = domain.records || [];

      const results = {
        success: true,
        created: 0,
        updated: 0,
        deleted: 0,
        errors: []
      };

      // Map OVH records by subdomain+type
      const ovhRecordMap = new Map();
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
        } catch (error) {
          results.errors.push({
            record: `${local.subdomain}.${domain.name}`,
            error: error.message
          });
        }
      }

      if (results.errors.length > 0) {
        results.success = false;
        results.error = `${results.errors.length} record(s) failed to sync`;
      }

      return results;
    } catch (error) {
      console.error('OVH syncDomain error:', error);
      return {
        success: false,
        error: error.message || 'Sync failed'
      };
    }
  }
}

export default new OvhService();
