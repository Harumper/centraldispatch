// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Cloudflare API (multi-provider L1): token verification and zone listing, enough to test a
 * credential and to feed the hub-zone / direct-emission checks (L3); and (certificate socle,
 * lot 1) the `_acme-challenge` TXT records CD's own issuer writes and deletes — symmetric with
 * ovhService. The token is a SCOPED API token (Zone:Read + DNS:Edit) — never the Global API
 * Key. It is only ever sent as a Bearer header and never logged.
 */
import { decrypt } from '../utils/encryption.js';

export const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4';
const TIMEOUT_MS = 8_000;

interface CfEnvelope<T> { success: boolean; errors?: Array<{ code: number; message: string }>; result?: T; result_info?: { page: number; total_pages: number } }

async function cfGet<T>(token: string, path: string, fetchImpl: typeof fetch = fetch, init: { method?: string; body?: unknown } = {}): Promise<CfEnvelope<T>> {
  const res = await fetchImpl(`${CLOUDFLARE_API}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => ({ success: false, errors: [{ code: res.status, message: res.statusText }] }))) as CfEnvelope<T>;
  if (!res.ok && body.success !== false) body.success = false;
  return body;
}

export interface CloudflareCredentialLike { apiToken: string | null; zoneApiToken?: string | null }

/** Decrypted DNS token, or throws a clear error (a credential of another provider has none). */
export function requireCloudflareToken(credential: CloudflareCredentialLike): string {
  const token = decrypt(credential.apiToken);
  if (!token) throw new Error('Cloudflare credential has no API token');
  return token;
}

class CloudflareService {
  /** GET /user/tokens/verify — the token is valid and active. Message never echoes the token. */
  async verifyToken(credential: CloudflareCredentialLike, fetchImpl: typeof fetch = fetch): Promise<{ success: boolean; status?: string; error?: string }> {
    try {
      const token = requireCloudflareToken(credential);
      const r = await cfGet<{ status: string }>(token, '/user/tokens/verify', fetchImpl);
      if (!r.success) return { success: false, error: r.errors?.map(e => e.message).join('; ') || 'Token rejected by Cloudflare' };
      return r.result?.status === 'active' ? { success: true, status: r.result.status } : { success: false, status: r.result?.status, error: `Token status is ${r.result?.status ?? 'unknown'}` };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /** Zones readable by the token (needs Zone:Read — the usual cause of lego's "failed to find zone"). */
  async listZones(credential: CloudflareCredentialLike, fetchImpl: typeof fetch = fetch): Promise<string[]> {
    const token = decrypt(credential.zoneApiToken) || requireCloudflareToken(credential);
    const names: string[] = [];
    for (let page = 1; page <= 10; page++) {
      const r = await cfGet<Array<{ name: string }>>(token, `/zones?per_page=50&page=${page}`, fetchImpl);
      if (!r.success) throw new Error(r.errors?.map(e => e.message).join('; ') || 'Cloudflare zone listing failed');
      names.push(...(r.result ?? []).map(z => z.name));
      if (!r.result_info || page >= r.result_info.total_pages) break;
    }
    return names;
  }

  private async zoneId(token: string, zone: string, fetchImpl: typeof fetch): Promise<string> {
    const r = await cfGet<Array<{ id: string }>>(token, `/zones?name=${encodeURIComponent(zone)}`, fetchImpl);
    const id = r.success ? r.result?.[0]?.id : undefined;
    if (!id) throw new Error(`Cloudflare zone ${zone} not found for this token`);
    return id;
  }

  /** Create a TXT record (`fqdn` = full record name). Returns the Cloudflare record id. */
  async createTxtRecord(credential: CloudflareCredentialLike, zone: string, fqdn: string, value: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    const token = requireCloudflareToken(credential);
    const zid = await this.zoneId(token, zone, fetchImpl);
    const r = await cfGet<{ id: string }>(token, `/zones/${zid}/dns_records`, fetchImpl, { method: 'POST', body: { type: 'TXT', name: fqdn, content: value, ttl: 60 } });
    if (!r.success || !r.result?.id) throw new Error(r.errors?.map(e => e.message).join('; ') || 'Cloudflare TXT creation failed');
    return r.result.id;
  }

  /** Delete the TXT records of `fqdn` whose value is EXACTLY `value` (quotes ignored). Idempotent: none → no-op. */
  async deleteTxtRecord(credential: CloudflareCredentialLike, zone: string, fqdn: string, value: string, fetchImpl: typeof fetch = fetch): Promise<number> {
    const token = requireCloudflareToken(credential);
    const zid = await this.zoneId(token, zone, fetchImpl);
    const r = await cfGet<Array<{ id: string; content: string }>>(token, `/zones/${zid}/dns_records?type=TXT&name=${encodeURIComponent(fqdn)}&per_page=100`, fetchImpl);
    if (!r.success) throw new Error(r.errors?.map(e => e.message).join('; ') || 'Cloudflare TXT listing failed');
    const unquote = (v: string) => v.replace(/^"|"$/g, '');
    const matches = (r.result ?? []).filter(rec => unquote(rec.content) === unquote(value));
    for (const rec of matches) {
      const d = await cfGet<{ id: string }>(token, `/zones/${zid}/dns_records/${rec.id}`, fetchImpl, { method: 'DELETE' });
      if (!d.success) throw new Error(d.errors?.map(e => e.message).join('; ') || 'Cloudflare TXT deletion failed');
    }
    return matches.length;
  }
}

export default new CloudflareService();
