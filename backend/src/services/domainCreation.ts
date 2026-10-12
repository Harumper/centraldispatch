// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Domain creation — the business logic behind POST /api/domains, extracted from the
 * route (Q1): name validation, derived provider, cert-mode resolution, direct-issuance
 * check, creation, automatic local split-DNS zone, audit and auto-apply. Behaviour
 * identical; the route only maps the result to HTTP.
 */
import { Prisma, type CertMode, type CertificateType, type WwwRedirect } from '@prisma/client';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import dnsService from './dnsService.js';
import traefikService from './traefikService.js';
import { resolveCertMode } from './acme/certMode.js';
import { validateDirectIssuance } from './acme/directIssuance.js';
import { masterSideConflict } from './traefik/dispatcherTls/http01Guard.js';

/** Pure local suffixes cannot obtain a publicly trusted certificate: steer to split-DNS. */
export const LOCAL_SUFFIX_WARNING =
  'Local suffixes (.local, .lan, …) cannot obtain a public certificate. Use a real sub-domain you own (e.g. lab.yourdomain.com) resolved internally — see Documentation → Local DNS & Split-DNS.';

export interface CreateDomainInput {
  name: string;
  description?: string | null;
  traefikId?: string | null;
  autoSync?: boolean;
  certificateType?: CertificateType | null;
  certMode?: CertMode;
  dnsCredentialId?: string | null;
  acmeCredentialId?: string | null;
  positionX?: number;
  positionY?: number;
  wildcardSans?: string[];
  wwwRedirect?: WwwRedirect | null;
  forceHttps?: boolean;
}

export type CreateDomainResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string };

export async function createDomainWithSetup(input: CreateDomainInput, userId: string | undefined): Promise<CreateDomainResult> {
  const {
    name,
    description,
    traefikId,
    autoSync,
    certificateType,
    certMode,
    dnsCredentialId,
    acmeCredentialId,
    positionX,
    positionY,
    wildcardSans,
    wwwRedirect,
    forceHttps
  } = input;

  // Validate domain name (allow subdomains and local TLDs)
  const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;
  if (!domainRegex.test(name) || name.length > 253) {
    return { ok: false as const, error: 'Invalid domain name' };
  }

  const domainName = name.toLowerCase();
  const isLocalDomain = dnsService.isLocalDomain(domainName);

  // `provider` is derived, never chosen by hand (the field had no functional reader):
  // LOCAL for a pure local suffix (.lan, .local…), MANUAL otherwise. Kept in DB so
  // exports/snapshots still serialise it. A local suffix has no public zone and
  // cannot get a publicly trusted cert — the response carries a warning steering to split-DNS.
  const effectiveProvider = isLocalDomain ? 'LOCAL' : 'MANUAL';
  const effectiveCertType = certificateType || 'LETSENCRYPT';
  // Lot A1: HTTP_PER_HOST only for a public domain (local suffix → DNS_WILDCARD).
  const mode = await resolveCertMode(domainName, certMode);
  // L3: direct issuance only for a public DNS_WILDCARD domain, with an existing active credential.
  const direct = await validateDirectIssuance(acmeCredentialId, { certMode: mode.certMode, isLocal: isLocalDomain });
  if (!direct.ok) return { ok: false as const, error: direct.error };
  // Lot C2: a per-host domain must not give the Master an HTTP-01 resolver over its Dispatchers' own HTTP-01
  const http01Clash = await masterSideConflict({ traefikId: traefikId ?? null, certMode: mode.certMode, tlsTermination: 'MASTER' });
  if (http01Clash) return { ok: false as const, error: http01Clash };

  const domain = await prisma.domain.create({
    data: {
      name: domainName,
      description,
      provider: effectiveProvider,
      traefikId,
      autoSync: autoSync || false,
      certificateType: effectiveCertType,
      certMode: mode.certMode,
      dnsCredentialId,
      acmeCredentialId: direct.acmeCredentialId,
      positionX: positionX || 0,
      positionY: positionY || 0,
      wildcardSans: wildcardSans || [],
      wwwRedirect: wwwRedirect || 'NONE',
      forceHttps: forceHttps !== false
    } as Prisma.DomainUncheckedCreateInput,
    include: {
      traefik: { select: { id: true, name: true } }
    }
  });

  // For local-suffix domains, automatically set up the internal DNS zone
  let dnsResult = null;

  if (isLocalDomain) {
    try {
      dnsResult = await dnsService.setupLocalDomain(domainName);
      console.log(`DNS setup for ${domainName}:`, dnsResult);
    } catch (localSetupError) {
      console.error(`Error setting up local domain ${domainName}:`, localSetupError);
      // Don't fail the domain creation, just log the error
    }
  }

  await logAudit({
    action: AuditAction.CREATE,
    category: AuditCategory.DOMAIN,
    resourceType: 'Domain',
    resourceId: domain.id,
    resourceName: domain.name,
    newState: { ...domain, dnsResult } as unknown as Prisma.InputJsonValue,
    userId
  });

  // Auto-apply config if domain is assigned to a Traefik instance
  if (traefikId) {
    traefikService.autoApplyConfig(traefikId).catch(err => {
      console.error('[Domain Create] Auto-apply failed:', err);
    });
  }

  // Return domain with local setup info
  const response = {
    ...domain,
    isLocal: isLocalDomain,
    localSetup: isLocalDomain ? { dns: dnsResult } : null,
    warning: isLocalDomain ? LOCAL_SUFFIX_WARNING : null,
    certModeWarning: mode.forced ? mode.reason : null
  };

  return { ok: true as const, body: response };
}
