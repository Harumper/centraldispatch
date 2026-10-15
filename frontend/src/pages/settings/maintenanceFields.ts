// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maintenance settings model shared by the MaintenanceSection instances (one per
 * Settings tab). Kept apart from the component so the pure pieces stay testable
 * and the component file exports a component only.
 */
import type { AppSettings } from '../../types/models';

export interface FormState {
  // Backup
  autoBackupEnabled: boolean;
  autoBackupSchedule: string;
  maxSnapshots: number;
  // Split-DNS S4
  localDnsCheckEnabled: boolean;
  localDnsCheckSchedule: string;
  // Canvas Lot 4: certificate sweep
  certCheckEnabled: boolean;
  certCheckSchedule: string;
  certExpiryWarnDays: number;
  // Track 2 brique 2-bis: scheduled backend TLS probe
  backendProbeEnabled: boolean;
  backendProbeFreshDays: number;
  // Retention
  auditLogRetentionDays: number;
  notifLogRetentionDays: number;
  archivedServicePurgeDays: number;
  emergencyAccessDurationMs: number;
  // Health
  globalHealthCheckIntervalSec: number;
}

export function emptyForm(s: AppSettings): FormState {
  return {
    autoBackupEnabled: s.autoBackupEnabled,
    autoBackupSchedule: s.autoBackupSchedule,
    maxSnapshots: s.maxSnapshots,
    localDnsCheckEnabled: s.localDnsCheckEnabled ?? true,
    localDnsCheckSchedule: s.localDnsCheckSchedule ?? '0 4 * * *',
    certCheckEnabled: s.certCheckEnabled ?? true,
    certCheckSchedule: s.certCheckSchedule ?? '0 5 * * *',
    certExpiryWarnDays: s.certExpiryWarnDays ?? 14,
    backendProbeEnabled: s.backendProbeEnabled ?? true,
    backendProbeFreshDays: s.backendProbeFreshDays ?? 7,
    auditLogRetentionDays: s.auditLogRetentionDays,
    notifLogRetentionDays: s.notifLogRetentionDays,
    archivedServicePurgeDays: s.archivedServicePurgeDays,
    emergencyAccessDurationMs: s.emergencyAccessDurationMs,
    globalHealthCheckIntervalSec: s.globalHealthCheckIntervalSec,
  };
}

export type MaintGroup = 'backups' | 'localDns' | 'certs' | 'backendProbe' | 'logs' | 'emergency' | 'health';

/**
 * Fields owned by each group. The Save button sends ONLY the fields of the groups
 * rendered by this instance (Settings Lot 1): before, one "Save all" posted the whole
 * form, so saving the retentions from System silently rewrote the backup and
 * split-DNS values held in memory by that tab.
 */
export const GROUP_FIELDS: Record<MaintGroup, ReadonlyArray<keyof FormState>> = {
  backups: ['autoBackupEnabled', 'autoBackupSchedule', 'maxSnapshots'],
  localDns: ['localDnsCheckEnabled', 'localDnsCheckSchedule'],
  certs: ['certCheckEnabled', 'certCheckSchedule', 'certExpiryWarnDays'],
  backendProbe: ['backendProbeEnabled', 'backendProbeFreshDays'],
  logs: ['auditLogRetentionDays', 'notifLogRetentionDays', 'archivedServicePurgeDays'],
  // Settings split: the former 'other' group, routed to the Authentication and Monitoring tabs.
  emergency: ['emergencyAccessDurationMs'],
  health: ['globalHealthCheckIntervalSec'],
};
export const ALL_GROUPS: MaintGroup[] = ['backups', 'localDns', 'certs', 'backendProbe', 'logs', 'emergency', 'health'];

export function pickGroupFields(form: FormState, groups: MaintGroup[]): Partial<FormState> {
  const out: Partial<FormState> = {};
  for (const g of groups) for (const k of GROUP_FIELDS[g]) (out as Record<string, unknown>)[k] = form[k];
  return out;
}
