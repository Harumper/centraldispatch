// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for global application settings, user preferences, and error logs.
 */
import { z } from 'zod';
import net from 'node:net';
import cron from 'node-cron';
import { DomainName } from './common.js';
import { classifyTraefikImage, SUPPORTED_RANGE_LABEL } from '../services/traefik/traefikVersionPolicy.js';

const AcmeChallengeTypeSchema = z.enum(['HTTP', 'DNS']);

// A cron the scheduler can actually run: the shape (5 or 6 fields) AND node-cron's own check — a well-formed but
// impossible expression (« 99 * * * * ») is refused here, never stored: stored, it made cron.schedule throw (the
// auto-backup task: an unhandled rejection, the API down and restarting on the same value) or the task silently off.
const Cron = z.string().min(9).max(64).regex(
  /^\S+( +\S+){4,5}$/,
  'cron must have 5 or 6 space-separated fields'
).refine((v) => cron.validate(v), 'invalid cron expression');

const Suffix = z.string().min(2).max(40).regex(
  /^\.[a-zA-Z0-9.-]+$/,
  'suffix must start with "." and contain only letters, digits, dot or dash'
);

const Forwarder = z.string().min(1).max(128);

// IPv4/IPv6 address, optionally with a /prefix (Traefik ipAllowList sourceRange).
const IpRange = z.string().min(1).max(64).refine(v => {
  const [ip, prefix, extra] = v.split('/');
  if (extra !== undefined) return false;
  const family = net.isIP(ip);
  if (family === 0) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  return Number(prefix) <= (family === 4 ? 32 : 128);
}, 'must be an IP or CIDR range');

const UpdateAppSettingsSchemaBase = z.object({
  // ACME
  acmeEmail: z.string().email().max(254).nullable().optional(),
  acmeServer: z.string().url().max(512).optional(),
  // Official image: only a stable tag the generated config supports (no v2.x, v4+, latest, rc).
  // Another repository (mirror, private build) is accepted; the UI warns it is untested.
  traefikImage: z.string().min(1).max(200).regex(
    /^[a-z0-9]+([._/-][a-z0-9]+)*(:[a-zA-Z0-9._-]+)?$/,
    'invalid image reference'
  ).refine(
    (v) => classifyTraefikImage(v) !== 'outOfRange',
    `unsupported Traefik version: use a stable tag from ${SUPPORTED_RANGE_LABEL} (e.g. traefik:v3.7.13), or a custom mirror image`
  ).nullable().optional(),
  // G1 Globalping (opt-in, third-party): a PUBLIC domain or IP; token is write-only ('' clears).
  globalpingEnabled: z.boolean().optional(),
  globalpingTarget: z.string().max(253).refine(
    (v) => v === '' || net.isIP(v) !== 0 || DomainName.safeParse(v).success,
    'must be a public domain name or IP'
  ).nullable().optional(),
  globalpingToken: z.string().max(200).nullable().optional(),
  globalpingMode: z.enum(['HTTP', 'PING']).optional(),
  metricsScrapeHost: z.string().min(1).max(253).regex(
    /^[a-zA-Z0-9.-]+$/,
    'must be a hostname or IP'
  ).nullable().optional(),
  // Split-DNS S2: LAN IP the local wildcard records point to ('' clears it).
  localDnsTargetIp: z.string().refine(v => v === '' || net.isIP(v) !== 0, 'must be an IP address').nullable().optional(),
  // Split-DNS S3: ranges allowed through the automatic lan-only middleware (never empty).
  lanRanges: z.array(IpRange).min(1).max(32).optional(),
  acmeChallengeType: AcmeChallengeTypeSchema.optional(),
  dnsProvider: z.string().max(64).nullable().optional(),
  dnsDelayBeforeCheck: z.number().int().min(0).max(3600).or(z.string().regex(/^\d+$/)).optional(),
  dnsResolvers: z.union([
    z.array(z.string().max(128)).max(16),
    z.string().max(1024),
  ]).optional(),
  /** L3: the hub (emission) credential. `ovhCredentialId` is still accepted as a legacy alias (preprocessed below). */
  acmeCredentialId: z.string().uuid().nullable().optional(),
  // Hub zone receiving the `_acme-challenge` CNAME delegations (lot 2 ACME).
  // Trailing dot tolerated (normalized by the route); '' clears the zone.
  acmeDelegationZone: z.string().max(254).regex(
    /^(?=.{1,254}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$/i,
    'must be a DNS zone name (e.g. example.com)'
  ).or(z.literal('')).nullable().optional(),

  // Backup
  autoBackupEnabled: z.boolean().optional(),
  autoBackupSchedule: Cron.optional(),
  maxSnapshots: z.number().int().min(1).max(1000).optional(),

  // Internal DNS
  dnsForwarders: z.array(Forwarder).max(8).optional(),
  dnsLocalSuffixes: z.array(Suffix).max(32).optional(),
  // Split-DNS S4: scheduled local-resolution check
  localDnsCheckEnabled: z.boolean().optional(),
  localDnsCheckSchedule: Cron.optional(),
  // Canvas Lot 4: TLS certificate sweep
  certCheckEnabled: z.boolean().optional(),
  certCheckSchedule: Cron.optional(),
  certExpiryWarnDays: z.number().int().min(1).max(90).optional(),
  // Track 2 brique 2-bis: scheduled backend TLS probe
  backendProbeEnabled: z.boolean().optional(),
  backendProbeFreshDays: z.number().int().min(1).max(90).optional(),

  // Maintenance
  auditLogRetentionDays: z.number().int().min(1).max(3650).optional(),
  notifLogRetentionDays: z.number().int().min(1).max(3650).optional(),
  archivedServicePurgeDays: z.number().int().min(1).max(3650).optional(),
  emergencyAccessDurationMs: z.number().int().min(60_000).max(86_400_000).optional(),

  // Health
  globalHealthCheckIntervalSec: z.number().int().min(10).max(3600).optional(),
}).strict();

export const UpdateAcmeEmailSchema = z.object({
  email: z.string().email().max(254),
}).strict();

// User preferences are a small bag of UI state.
export const UpdatePreferencesSchema = z.object({
  canvasZoom: z.number().min(0.1).max(5).optional(),
  canvasPositionX: z.number().optional(),
  canvasPositionY: z.number().optional(),
  theme: z.enum(['dark', 'light']).optional(),
  sidebarCollapsed: z.boolean().optional(),
}).strict();

export const ResolveManyErrorsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
}).strict();

export const CleanupErrorsSchema = z.object({
  olderThanDays: z.number().int().min(1).max(3650).optional(),
}).strict();

export type UpdateAppSettingsInput = z.infer<typeof UpdateAppSettingsSchema>;

/** Request body: a legacy `ovhCredentialId` (pre-L3 clients, stale drafts) is the hub credential. */
export const UpdateAppSettingsSchema = z.preprocess((v) => {
  if (v && typeof v === 'object' && !Array.isArray(v) && 'ovhCredentialId' in v && !('acmeCredentialId' in v)) {
    const { ovhCredentialId, ...rest } = v as Record<string, unknown>;
    return { ...rest, acmeCredentialId: ovhCredentialId };
  }
  return v;
}, UpdateAppSettingsSchemaBase);
