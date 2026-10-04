// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared SSRF guard. One blocklist definition (used by the backend health checks and the
 * notification webhooks): loopback, link-local (where 169.254.169.254 cloud metadata
 * lives), known cloud-metadata IPs and the unspecified address are never legitimate
 * targets. RFC1918 stays ALLOWED by default — pointing at internal hosts is this
 * product's core use case (backends, a signal-cli on the compose network…); callers that
 * want it stricter pass `blockPrivate: true` (the health check's env opt-in).
 */
import net from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';

export function buildSsrfBlocklist({ blockPrivate = false }: { blockPrivate?: boolean } = {}): net.BlockList {
  const bl = new net.BlockList();
  // Loopback
  bl.addSubnet('127.0.0.0', 8, 'ipv4');
  bl.addAddress('::1', 'ipv6');
  // Link-local — covers 169.254.169.254 (AWS/GCP/Azure IMDS)
  bl.addSubnet('169.254.0.0', 16, 'ipv4');
  bl.addSubnet('fe80::', 10, 'ipv6');
  // Other cloud metadata endpoints
  bl.addAddress('100.100.100.200', 'ipv4'); // Alibaba
  bl.addAddress('192.0.0.192', 'ipv4');     // Oracle
  // Unspecified / "this host"
  bl.addSubnet('0.0.0.0', 8, 'ipv4');
  bl.addAddress('::', 'ipv6');
  if (blockPrivate) {
    bl.addSubnet('10.0.0.0', 8, 'ipv4');
    bl.addSubnet('172.16.0.0', 12, 'ipv4');
    bl.addSubnet('192.168.0.0', 16, 'ipv4');
    bl.addSubnet('fc00::', 7, 'ipv6'); // IPv6 ULA
  }
  return bl;
}

/**
 * Resolve `host` and return an IP safe to connect to, or null if it (or ANY of its
 * resolved addresses) falls in the blocklist. Connecting to the returned IP pins the
 * target and closes the DNS-rebinding window between check and connect.
 */
export async function resolveGuardedIp(host: string, blocklist: net.BlockList, label: string): Promise<string | null> {
  let addrs: { address: string; family: number }[];
  try {
    addrs = await dnsLookup(host, { all: true });
  } catch {
    return null; // unresolvable → unreachable
  }
  if (addrs.length === 0) return null;
  for (const a of addrs) {
    const type = a.family === 6 ? 'ipv6' : 'ipv4';
    if (blocklist.check(a.address, type)) {
      console.warn(`[${label}] Blocked SSRF attempt: ${host} → ${a.address}`);
      return null;
    }
  }
  return addrs[0].address;
}

const WEBHOOK_BLOCKLIST = buildSsrfBlocklist(); // private ranges allowed: signal-cli & co live there

/**
 * Admin-set webhook/API URLs (Discord, Signal…): refuse anything that is not http(s) or
 * that resolves to a blocked address, so even a mistyped URL never hits loopback or the
 * cloud metadata service. Throws a readable Error; the sender reports it as the failure.
 */
export async function assertPublicWebhookUrl(rawUrl: string, label: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`${label}: invalid URL`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${label}: only http(s) URLs are allowed`);
  }
  if (await resolveGuardedIp(url.hostname, WEBHOOK_BLOCKLIST, label) === null) {
    throw new Error(`${label}: host "${url.hostname}" is unresolvable or resolves to a blocked address (loopback, link-local or cloud metadata)`);
  }
}
