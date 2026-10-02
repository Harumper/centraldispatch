// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for the local DNS (Technitium) mutation routes — the last family
 * of mutating routes that sent raw type/value/ttl to the DNS server.
 */
import net from 'net';
import { z } from 'zod';
import { DomainName, Subdomain } from './common.js';

// Mirrors the Prisma DnsRecordType enum.
export const DnsRecordTypeSchema = z.enum(['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'NS', 'PTR']);
export type DnsRecordTypeInput = z.infer<typeof DnsRecordTypeSchema>;

/** Hostname-valued records accept a trailing dot (FQDN form). */
const HostTarget = z.string().min(1).max(253).refine(v => DomainName.safeParse(v.replace(/\.$/, '')).success, 'must be a valid hostname');

const RecordValue = z.string().min(1).max(1024);

function valueMatchesType(type: DnsRecordTypeInput, value: string): string | null {
  switch (type) {
    case 'A': return net.isIPv4(value) ? null : 'A record value must be an IPv4 address';
    case 'AAAA': return net.isIPv6(value) ? null : 'AAAA record value must be an IPv6 address';
    case 'CNAME': case 'NS': case 'PTR': case 'MX':
      return HostTarget.safeParse(value).success ? null : `${type} record value must be a hostname`;
    case 'TXT': case 'SRV': return null; // free text / "prio weight port target" — left to the server
  }
}

export const CreateZoneSchema = z.object({
  zone: DomainName,
}).strict();

export const AddDnsRecordSchema = z.object({
  subdomain: Subdomain.optional(),
  type: DnsRecordTypeSchema.optional(),
  value: RecordValue,
  ttl: z.number().int().min(30).max(604800).optional(),
  priority: z.number().int().min(0).max(65535).optional(),
}).strict().superRefine((r, ctx) => {
  const err = valueMatchesType(r.type ?? 'A', r.value);
  if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: err });
});

export const DeleteDnsRecordSchema = z.object({
  subdomain: Subdomain.optional(),
  type: DnsRecordTypeSchema.optional(),
  value: RecordValue,
}).strict();

export const SetupLocalDomainSchema = z.object({
  domain: DomainName,
  serverIp: z.string().refine(v => net.isIP(v) !== 0, 'serverIp must be an IP address').optional(),
}).strict();

// Same shape as AppSettings.dnsForwarders (schemas/settings.ts): IP, host or DoH URL.
export const SetForwardersSchema = z.object({
  forwarders: z.array(z.string().min(1).max(128)).min(1).max(8),
}).strict();
