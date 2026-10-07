// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * E1 — does the VPN endpoint name really reach this server over UDP? It must resolve
 * (through PUBLIC resolvers: the internal split-DNS could answer with a LAN address) to the
 * server's public IP, DNS only: an HTTP proxy such as Cloudflare's orange cloud answers with
 * its own addresses and never forwards the VPN's UDP. Informative — it never blocks a save.
 */
import { Resolver } from 'dns/promises';
import { getPublicIp } from '../../services/dynhostService.js';
import { parseCidr, overlaps } from './cidr.js';
import { publicPort } from './vpnConstants.js';

/** Cloudflare's published IPv4 ranges (https://www.cloudflare.com/ips-v4). */
export const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];
const PUBLIC_RESOLVERS = ['1.1.1.1', '8.8.8.8'];

export type EndpointVerdict = 'ok' | 'mismatch' | 'proxied' | 'unresolved' | 'private' | 'unknownPublicIp';
export interface EndpointCheck {
  host: string;
  port: number;
  resolved: string[];
  publicIp: string | null;
  proxy: 'cloudflare' | null;
  verdict: EndpointVerdict;
}

export interface CheckDeps { resolve4: (host: string) => Promise<string[]>; publicIp: () => Promise<string | null> }
const defaults: CheckDeps = {
  resolve4: async (host) => { const r = new Resolver({ timeout: 3000, tries: 2 }); r.setServers(PUBLIC_RESOLVERS); return r.resolve4(host); },
  publicIp: () => getPublicIp().catch(() => null),
};

const isIpv4 = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
const inCidr = (ip: string, cidr: string) => overlaps(parseCidr(`${ip}/32`)!, parseCidr(cidr)!);
export const isCloudflareIp = (ip: string) => isIpv4(ip) && CLOUDFLARE_V4.some((c) => inCidr(ip, c));
/** Private, CGNAT, loopback or link-local: not reachable from the Internet. */
const NON_PUBLIC = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16'];
const isNonPublic = (ip: string) => NON_PUBLIC.some((c) => inCidr(ip, c));

/** Checks the public HOST; the port reported is the one the machines will dial (VPN_PUBLIC_PORT). */
export async function checkEndpoint(publicHost: string, deps: CheckDeps = defaults): Promise<EndpointCheck> {
  const host = publicHost.trim().toLowerCase();
  const port = publicPort();
  const resolved = isIpv4(host) ? [host] : await deps.resolve4(host).catch(() => [] as string[]);
  const base = { host, port, resolved, publicIp: null as string | null, proxy: null as EndpointCheck['proxy'] };
  if (resolved.length === 0) return { ...base, verdict: 'unresolved' };
  if (resolved.some(isCloudflareIp)) return { ...base, proxy: 'cloudflare', verdict: 'proxied' };
  if (resolved.every(isNonPublic)) return { ...base, verdict: 'private' };
  const publicIp = await deps.publicIp();
  if (!publicIp) return { ...base, verdict: 'unknownPublicIp' };
  return { ...base, publicIp, verdict: resolved.includes(publicIp) ? 'ok' : 'mismatch' };
}
