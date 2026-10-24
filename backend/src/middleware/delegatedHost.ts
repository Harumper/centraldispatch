// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation hardening (recon 24/10) — what a DELEGATED account (scoped: a client or a scoped operator) may point a backend
 * at. The perimeter guard compared host TEXT only, so a name resolving elsewhere (`10.88.0.5.nip.io`, a domain the
 * delegate controls), another case (`NAS.lan`) or an edited host reached another perimeter's VPN machine or a service of
 * the CentralDispatch host. For a delegated account the host is now an IPv4 LITERAL (a name could re-resolve at every
 * connection: anti-rebinding by construction), in canonical form, and refused when it is:
 *  - loopback / link-local / cloud metadata / unspecified (ssrfGuard, imported unchanged), multicast or reserved;
 *  - in the VPN overlay, unless it is a machine of the delegate's own perimeter (its backend in scope);
 *  - an address of the CentralDispatch host or of its container networks (Docker subnets and gateways, the host's LAN
 *    address used by the split-DNS, DNS_SERVER_IP) — unverifiable (Docker unreachable) → refused, never guessed.
 * An administrator (unscoped) is not concerned: names and any host as before.
 */
import net from 'node:net';
import prisma from '../config/database.js';
import { docker } from '../services/traefik/dockerClient.js';
import { buildSsrfBlocklist, resolveGuardedIp } from '../services/ssrfGuard.js';
import { isInScope, type Scope } from '../utils/scope.js';

export interface HostRefusal { status: number; error: string; code: string }

const CANONICAL_V4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const SSRF = buildSsrfBlocklist(); // loopback, link-local (+ IMDS), cloud metadata, unspecified — private ranges allowed
const RESERVED = new net.BlockList();
RESERVED.addSubnet('224.0.0.0', 4, 'ipv4'); // multicast
RESERVED.addSubnet('240.0.0.0', 4, 'ipv4'); // reserved, broadcast included

const refuse = (status: number, code: string, error: string): HostRefusal => ({ status, code, error });

function inCidr(ip: string, cidr: string | null | undefined): boolean {
  const [network, prefix] = (cidr ?? '').split('/');
  if (!network || !net.isIPv4(network) || !prefix) return false;
  const b = new net.BlockList();
  b.addSubnet(network, Number(prefix), 'ipv4');
  return b.check(ip, 'ipv4');
}

/** 'own' = a VPN machine of the delegate's perimeter; 'refuse' = another overlay address; 'outside' = not in the overlay. */
async function overlayDecision(scope: Scope, ip: string): Promise<'own' | 'refuse' | 'outside'> {
  const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' }, select: { cidr: true } });
  if (!vpn || !inCidr(ip, vpn.cidr)) return 'outside';
  const node = await prisma.meshNode.findUnique({ where: { meshIp: ip }, select: { revokedAt: true, backend: { select: { id: true } } } });
  return node && !node.revokedAt && node.backend && (await isInScope(scope, 'backend', node.backend.id)) ? 'own' : 'refuse';
}

/** The CentralDispatch host's own addresses and its container networks; null = cannot be read (→ refuse). */
async function cdHostAddresses(): Promise<net.BlockList | null> {
  const b = new net.BlockList();
  try {
    for (const n of await docker.listNetworks()) {
      for (const c of n.IPAM?.Config ?? []) {
        const [subnet, prefix] = (c.Subnet ?? '').split('/');
        if (net.isIPv4(subnet) && prefix) b.addSubnet(subnet, Number(prefix), 'ipv4');
        if (c.Gateway && net.isIPv4(c.Gateway)) b.addAddress(c.Gateway, 'ipv4');
      }
    }
  } catch (e) {
    console.error('[Delegation] Docker networks unreadable — delegated backend hosts refused until it answers:', (e as Error).message);
    return null;
  }
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { localDnsTargetIp: true } });
  for (const ip of [s?.localDnsTargetIp, process.env.DNS_SERVER_IP]) if (ip && net.isIPv4(ip)) b.addAddress(ip, 'ipv4');
  return b;
}

/** null = acceptable for this delegated account; otherwise why not (the guard answers it as is). */
export async function delegatedHostRefusal(scope: Scope, host: string): Promise<HostRefusal | null> {
  if (/^[\d.]+$/.test(host) && !CANONICAL_V4.test(host)) return refuse(400, 'BACKEND_HOST_NOT_CANONICAL', 'Write the IPv4 address in its plain form (four numbers 0-255, no leading zero)');
  if (!net.isIP(host)) return refuse(400, 'BACKEND_HOST_IP_REQUIRED', 'A delegated account points a backend at an IPv4 address, not a name: a name can resolve elsewhere later');
  if (!net.isIPv4(host)) return refuse(400, 'BACKEND_HOST_IPV4_ONLY', 'A delegated account points a backend at an IPv4 address');
  if (RESERVED.check(host, 'ipv4') || !(await resolveGuardedIp(host, SSRF, 'Delegation'))) {
    return refuse(403, 'BACKEND_HOST_RESERVED', 'Loopback, link-local, cloud-metadata, multicast and reserved addresses cannot be a backend');
  }
  const overlay = await overlayDecision(scope, host);
  if (overlay === 'own') return null;
  if (overlay === 'refuse') return refuse(403, 'BACKEND_HOST_OUT_OF_PERIMETER', 'This VPN address is not one of your perimeter\'s machines');
  const internal = await cdHostAddresses();
  if (!internal) return refuse(503, 'BACKEND_HOST_UNVERIFIABLE', 'The address cannot be checked right now — try again in a moment');
  if (internal.check(host, 'ipv4')) return refuse(403, 'BACKEND_HOST_INTERNAL', 'An address of the CentralDispatch host or of its container networks cannot be a backend');
  // DECISION PENDING (JS): any other LAN / public IPv4 is accepted here — the delegation model owns no IP range, so a
  // delegate's own servers cannot be told apart from anyone else's. Stricter (« provably in the perimeter » only) would
  // refuse every non-VPN backend of a delegate.
  return null;
}
