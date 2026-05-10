import {
  DomainProvider,
  DomainSyncStatus,
  CertificateType,
  WwwRedirect,
  DnsRecordType,
  DnsRecordStatus,
  DynHostProvider,
} from '@prisma/client';

export interface CreateDomainDTO {
  name: string;
  description?: string;
  provider?: DomainProvider;
  traefikId?: string;
  forceHttps?: boolean;
  wwwRedirect?: WwwRedirect;
  certificateType?: CertificateType;
  wildcardSans?: string[];
  ovhCredentialId?: string;
  autoSync?: boolean;
}

export interface UpdateDomainDTO extends Partial<CreateDomainDTO> {
  syncStatus?: DomainSyncStatus;
  positionX?: number;
  positionY?: number;
}

export interface DnsRecordDTO {
  subdomain?: string;
  type: DnsRecordType;
  value: string;
  ttl?: number;
  priority?: number;
  status?: DnsRecordStatus;
  traefikEnabled?: boolean;
}

export interface DynHostConfigDTO {
  provider: DynHostProvider;
  hostname: string;
  username: string;
  password: string;
  enabled?: boolean;
  checkInterval?: number;
}

export interface DomainSyncResult {
  success: boolean;
  recordsSynced: number;
  recordsFailed: number;
  errors: string[];
}

export interface CertificateInfo {
  type: CertificateType;
  certPath?: string;
  keyPath?: string;
  expiresAt?: Date;
  isValid: boolean;
}

export interface DomainWithRelations {
  id: string;
  name: string;
  description?: string | null;
  provider: DomainProvider;
  syncStatus: DomainSyncStatus;
  traefikId?: string | null;
  forceHttps: boolean;
  wwwRedirect: WwwRedirect;
  certificateType: CertificateType;
  wildcardSans: string[];
  routes: Array<{
    id: string;
    name: string;
    subdomain: string;
    pathPrefix?: string | null;
    serviceUrl: string;
    enabled: boolean;
  }>;
  records: Array<{
    id: string;
    subdomain: string;
    type: DnsRecordType;
    value: string;
    status: DnsRecordStatus;
  }>;
  dynHost?: {
    id: string;
    provider: DynHostProvider;
    hostname: string;
    enabled: boolean;
    lastIp?: string | null;
    lastUpdate?: Date | null;
  } | null;
  localCertificate?: {
    id: string;
    certPath: string;
    keyPath: string;
    expiresAt: Date;
  } | null;
}
