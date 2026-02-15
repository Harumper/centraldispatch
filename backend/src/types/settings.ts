import { AcmeChallengeType, DnsProvider } from '@prisma/client';

export interface UpdateSettingsDTO {
  acmeEmail?: string;
  acmeServer?: string;
  acmeChallengeType?: AcmeChallengeType;
  dnsProvider?: DnsProvider;
  dnsDelayBeforeCheck?: number;
  dnsResolvers?: string[];
  ovhCredentialId?: string;
  defaultCertResolver?: string;
}

export interface ContainerUpdateConfigDTO {
  enabled?: boolean;
  checkSchedule?: string;
  autoUpdate?: boolean;
  maintenanceWindowEnabled?: boolean;
  maintenanceWindowStart?: number;
  maintenanceWindowEnd?: number;
  excludeInstances?: string[];
  notifyOnAvailable?: boolean;
  notifyOnUpdate?: boolean;
  notifyOnFailure?: boolean;
}
