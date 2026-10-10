// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Multi-provider L2 — which DNS credentials an ACME emitter receives, and the env vars lego
 * expects for each provider. ONE place for the predicate (emitter + DNS-01 + a DNS_WILDCARD
 * domain in scope) so compose injection and the B4 fingerprint can never disagree.
 *
 * Pure (no decryption here): the env vars themselves are built by composeGenerator.envForCredential.
 */
import { isAcmeEmitter, type AcmeEmitterInstance } from './acmeEmitter.js';
import { needsDnsResolver, type InstanceCertScope } from './acmeModes.js';

/** A DNS credential row (secrets still encrypted). `provider` absent = legacy OVH row/fixture. */
export interface DnsCredentialLike {
  id?: string;
  provider?: string | null;
  updatedAt?: Date | string | null;
  endpoint?: string | null;
  appKey?: string | null;
  appSecret?: string | null;
  consumerKey?: string | null;
  apiToken?: string | null;
  zoneApiToken?: string | null;
}

export interface EmissionContext {
  globalSettings?: { acmeChallengeType?: string; masterTlsSource?: string | null; [key: string]: unknown } | null;
  /** The hub (settings) credential — historically named ovhCredential; any provider since L2. */
  ovhCredential?: DnsCredentialLike | null;
  /** Direct-emission credentials of domains in scope (L3). */
  extraCredentials?: DnsCredentialLike[] | null;
}

export function providerOf(cred: DnsCredentialLike): string {
  return (cred.provider ?? (cred.appKey ? 'OVH' : '')).toUpperCase();
}

/** Credentials actually injected: hub + extras, deduplicated by id, only those with their provider's secret. */
export function emissionCredentials(ctx: EmissionContext, instance: AcmeEmitterInstance & InstanceCertScope): DnsCredentialLike[] {
  if (!isAcmeEmitter(instance, ctx.globalSettings) || ctx.globalSettings?.acmeChallengeType !== 'DNS' || !needsDnsResolver(instance)) return [];
  const out: DnsCredentialLike[] = [];
  const seen = new Set<string>();
  for (const cred of [ctx.ovhCredential, ...(ctx.extraCredentials ?? [])]) {
    if (!cred || !hasSecret(cred)) continue;
    const key = cred.id ?? JSON.stringify(cred);
    if (seen.has(key)) continue;
    seen.add(key); out.push(cred);
  }
  return out;
}

function hasSecret(cred: DnsCredentialLike): boolean {
  const p = providerOf(cred);
  if (p === 'OVH') return !!cred.appKey;
  if (p === 'CLOUDFLARE') return !!cred.apiToken;
  return false;
}

/**
 * B4 fingerprint material: never a secret. A single OVH credential keeps the historical
 * `id:updatedAt` form so existing containers are not flagged after this deploy; anything
 * else (other provider, several credentials) is `provider:id:updatedAt` joined, sorted.
 */
export function emissionFingerprintMaterial(creds: DnsCredentialLike[]): string {
  if (creds.length === 0) return 'none';
  const stamp = (c: DnsCredentialLike) => (c.updatedAt instanceof Date ? c.updatedAt.toISOString() : String(c.updatedAt ?? ''));
  if (creds.length === 1 && providerOf(creds[0]) === 'OVH') return `${creds[0].id ?? ''}:${stamp(creds[0])}`;
  return creds.map(c => `${providerOf(c)}:${c.id ?? ''}:${stamp(c)}`).sort().join('|');
}
