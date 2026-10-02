// SPDX-License-Identifier: AGPL-3.0-or-later
import { AcmeChallengeType, DnsProvider } from '@prisma/client';

export interface UpdateSettingsDTO {
  acmeEmail?: string;
  acmeServer?: string;
  acmeChallengeType?: AcmeChallengeType;
  dnsProvider?: DnsProvider;
  dnsDelayBeforeCheck?: number;
  dnsResolvers?: string[];
  acmeCredentialId?: string;
}

export interface ContainerUpdateConfigDTO {
  enabled?: boolean;
  checkSchedule?: string;
  autoUpdate?: boolean;
  maintenanceWindowEnabled?: boolean;
  maintenanceWindowStart?: number;
  maintenanceWindowEnd?: number;
  notifyOnAvailable?: boolean;
  notifyOnUpdate?: boolean;
  notifyOnFailure?: boolean;
}
