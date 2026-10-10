// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * DNS-challenge environment variables injected into emitting Traefik containers.
 * Extracted from composeGenerator (Q1): pure mapping, consumed by both the compose
 * preview and the Dockerode container creation.
 */
import { decrypt } from '../../utils/encryption.js';
import { emissionCredentials, providerOf, type DnsCredentialLike } from './emissionCredentials.js';
import type { CredentialContext, InstanceForDeploy } from './composeGenerator.js';

/**
 * Build the DNS-01 environment of an ACME emitter: the lego variables of every emission
 * credential (hub, and domain-level ones in L3), dispatched on the credential's provider.
 * EXP02-ACME: single point of guard — emissionCredentials() applies the SAME predicate as the
 * certResolver gate (emitter + DNS challenge + a DNS_WILDCARD domain in scope), so an internal
 * dispatcher can never receive a decrypted credential.
 */
/**
 * lego env vars of one credential, decrypted here, at the single injection point:
 *  - OVH        → OVH_ENDPOINT / OVH_APPLICATION_KEY / OVH_APPLICATION_SECRET / OVH_CONSUMER_KEY (unchanged)
 *  - CLOUDFLARE → CF_DNS_API_TOKEN (+ CF_ZONE_API_TOKEN when a separate Zone:Read token is set)
 * lego reads both sets in the same process, so a Master can emit for several providers.
 */
export function envForCredential(cred: DnsCredentialLike): string[] {
  const p = providerOf(cred);
  if (p === 'OVH') {
    return [
      `OVH_ENDPOINT=${cred.endpoint || 'ovh-eu'}`,
      `OVH_APPLICATION_KEY=${decrypt(cred.appKey)}`,
      `OVH_APPLICATION_SECRET=${decrypt(cred.appSecret)}`,
      `OVH_CONSUMER_KEY=${decrypt(cred.consumerKey)}`,
    ];
  }
  if (p === 'CLOUDFLARE') {
    const env = [`CF_DNS_API_TOKEN=${decrypt(cred.apiToken)}`];
    const zone = decrypt(cred.zoneApiToken);
    if (zone) env.push(`CF_ZONE_API_TOKEN=${zone}`);
    return env;
  }
  return [];
}

export function buildDnsEnvVars(credentialContext: CredentialContext, instance: InstanceForDeploy): string[] {
  return [...emissionCredentials(credentialContext, instance).flatMap(envForCredential), ...(credentialContext.dispatcherEnv ?? [])];
}
