// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Real usage of an OVH API credential by a domain.
 *
 * `Domain.dnsCredentialId` is only meaningful for a DynHost in OVH_API mode (the API
 * alternative to the native login/password DynHost). ACME never reads it (it uses the
 * global hub credential, AppSettings.dnsCredentialId). A link on a domain whose DynHost
 * is native or absent is a phantom: it must neither count as a dependency nor survive.
 */
import type { Prisma } from '@prisma/client';
import prisma from '../config/database.js';

/** Domains that really use this credential: DynHost OVH_API link, or direct certificate issuance (L3). */
export function realCredentialUsageWhere(credentialId: string): Prisma.DomainWhereInput {
  return { OR: [{ dnsCredentialId: credentialId, dynHost: { is: { provider: 'OVH_API' } } }, { acmeCredentialId: credentialId }] };
}
/** DynHost (OVH_API) usage only — the historical predicate. */
export function dynHostCredentialUsageWhere(credentialId: string): Prisma.DomainWhereInput {
  return { dnsCredentialId: credentialId, dynHost: { is: { provider: 'OVH_API' } } };
}

/** Domains carrying a link nobody reads: no DynHost, or a DynHost that is not OVH_API. */
export const PHANTOM_CREDENTIAL_LINK_WHERE: Prisma.DomainWhereInput = {
  dnsCredentialId: { not: null },
  OR: [{ dynHost: { is: null } }, { dynHost: { is: { provider: { not: 'OVH_API' } } } }],
};

/**
 * Drop the domain's credential link unless its DynHost is (now) OVH_API. Called when a
 * DynHost is deleted or switched away from OVH_API, so no phantom link is left behind.
 */
export async function clearPhantomCredentialLink(domainId: string, provider: string | null): Promise<void> {
  if (provider === 'OVH_API') return;
  const { count } = await prisma.domain.updateMany({ where: { id: domainId, dnsCredentialId: { not: null } }, data: { dnsCredentialId: null } });
  if (count > 0) console.log(`[CredentialLink] Cleared the OVH credential link of domain ${domainId} (DynHost ${provider ?? 'removed'} does not use it)`);
}
