// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — `_acme-challenge` TXT writes, per DNS provider (OVH via ovhService, which
 * bundles the zone refresh; Cloudflare via cloudflareService). Deletion is always BY EXACT
 * VALUE and idempotent: the third-party placeholder and a concurrent challenge (other values)
 * under the same name are never touched.
 */
import prisma from '../../config/database.js';
import ovhService from '../ovhService.js';
import cloudflareService from '../cloudflareService.js';

export interface TxtOps {
  create(zone: string, fqdn: string, value: string): Promise<void>;
  deleteByValue(zone: string, fqdn: string, value: string): Promise<void>;
}

type Credential = NonNullable<Awaited<ReturnType<typeof prisma.dnsCredential.findUnique>>>;
type OvhCredential = Parameters<typeof ovhService.createDnsRecord>[0];

/** `_acme-challenge.a.example.com` in zone `example.com` → `_acme-challenge.a`. */
export function subdomainIn(fqdn: string, zone: string): string {
  const f = fqdn.toLowerCase(); const z = zone.toLowerCase();
  if (!f.endsWith(`.${z}`)) throw new Error(`${fqdn} is not inside zone ${zone}`);
  return f.slice(0, -(z.length + 1));
}

const unquote = (v: string) => v.replace(/^"|"$/g, '');

function ovhOps(credential: Credential): TxtOps {
  const cred = credential as unknown as OvhCredential;
  return {
    async create(zone, fqdn, value) {
      const rec = await ovhService.createDnsRecord(cred, zone, { subdomain: subdomainIn(fqdn, zone), fieldType: 'TXT', target: value, ttl: 60 });
      if (rec.id == null) throw new Error('OVH createDnsRecord returned no id');
    },
    async deleteByValue(zone, fqdn, value) {
      const sub = subdomainIn(fqdn, zone);
      for (const r of await ovhService.getDnsRecords(cred, zone)) {
        if (r.subdomain === sub && r.type === 'TXT' && unquote(r.value) === unquote(value)) await ovhService.deleteDnsRecord(cred, zone, r.id);
      }
    },
  };
}

function cloudflareOps(credential: Credential): TxtOps {
  return {
    async create(zone, fqdn, value) { await cloudflareService.createTxtRecord(credential, zone, fqdn, value); },
    async deleteByValue(zone, fqdn, value) { await cloudflareService.deleteTxtRecord(credential, zone, fqdn, value); },
  };
}

export function txtOpsFor(credential: Credential): TxtOps {
  const provider = (credential.provider ?? 'OVH').toUpperCase();
  if (provider === 'OVH') return ovhOps(credential);
  if (provider === 'CLOUDFLARE') return cloudflareOps(credential);
  throw new Error(`DNS provider ${provider} cannot answer DNS-01 challenges yet`);
}

/** Zones of a credential's account. */
export async function zonesOfCredential(credential: Credential): Promise<string[]> {
  const provider = (credential.provider ?? 'OVH').toUpperCase();
  if (provider === 'CLOUDFLARE') return cloudflareService.listZones(credential);
  return ovhService.listDomains(credential as unknown as OvhCredential);
}
