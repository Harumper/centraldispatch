// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * DNS lookups on a zone's AUTHORITATIVE nameservers (lot 3 ACME, extracted from
 * the EXP-02 propagation probe, wildcardIssuerPorts.ts). A recursive resolver
 * can negative-cache a freshly created `_acme-challenge` CNAME/TXT; querying
 * the authoritative servers bypasses every cache. Public resolvers are used
 * ONLY to discover the (stable) NS records.
 */
import { Resolver } from 'node:dns/promises';

export interface ResolverPort {
  resolveNs(name: string): Promise<string[]>;
  resolve4(host: string): Promise<string[]>;
  resolveCnameOn(nameserverIp: string, name: string): Promise<string[]>;
  /** TXT values of `name` as answered by ONE server (chunks joined). Throws ENODATA/ENOTFOUND like node:dns. */
  resolveTxtOn(serverIp: string, name: string): Promise<string[]>;
  /** A records of `name` as answered by ONE server (authoritative NS or a public recursive). Throws ENODATA/ENOTFOUND like node:dns. */
  resolve4On(serverIp: string, name: string): Promise<string[]>;
}

/** Outcome of an A lookup used as a leak probe: NXDOMAIN/NODATA = nothing answered, 'leaks' = an address came back. */
export type ProbeOutcome = 'nxdomain' | 'leaks' | 'error';

export function classifyProbe(run: () => Promise<string[]>): Promise<ProbeOutcome> {
  return run().then(
    (addrs) => (addrs.length > 0 ? 'leaks' : 'nxdomain'),
    (error: unknown) => {
      const code = (error as { code?: string })?.code;
      return code === 'ENOTFOUND' || code === 'ENODATA' ? 'nxdomain' : 'error';
    },
  );
}

const PUBLIC_RESOLVERS = ['1.1.1.1', '8.8.8.8'];
const LOOKUP_TIMEOUT_MS = 5_000;

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms}ms`)), ms); });
  return Promise.race([p, timeout]).finally(() => { if (timer) clearTimeout(timer); });
}

export function nodeResolverPort(): ResolverPort {
  const bootstrap = new Resolver();
  bootstrap.setServers(PUBLIC_RESOLVERS);
  return {
    resolveNs: (name) => withTimeout(bootstrap.resolveNs(name), LOOKUP_TIMEOUT_MS, `NS lookup ${name}`),
    resolve4: (host) => withTimeout(bootstrap.resolve4(host), LOOKUP_TIMEOUT_MS, `A lookup ${host}`),
    resolveCnameOn: (ip, name) => {
      const r = new Resolver();
      r.setServers([ip]);
      return withTimeout(r.resolveCname(name), LOOKUP_TIMEOUT_MS, `CNAME lookup ${name} @${ip}`);
    },
    resolveTxtOn: (ip, name) => {
      const r = new Resolver();
      r.setServers([ip]);
      return withTimeout(r.resolveTxt(name).then(chunks => chunks.map(parts => parts.join(''))), LOOKUP_TIMEOUT_MS, `TXT lookup ${name} @${ip}`);
    },
    resolve4On: (ip, name) => {
      const r = new Resolver();
      r.setServers([ip]);
      return withTimeout(r.resolve4(name), LOOKUP_TIMEOUT_MS, `A lookup ${name} @${ip}`);
    },
  };
}

export interface AuthoritativeZone { zone: string; hosts: string[]; ips: string[] }

/**
 * Walk up the labels of `name` until a zone with NS records is found (a
 * sub-domain like app.example.com has no NS of its own). Bounded by maxDepth.
 */
export async function findAuthoritativeNameservers(name: string, port: ResolverPort, maxDepth = 6): Promise<AuthoritativeZone> {
  const labels = name.toLowerCase().replace(/\.$/, '').split('.');
  let lastError: unknown;
  for (let i = 0; i < Math.min(maxDepth, labels.length - 1); i++) {
    const zone = labels.slice(i).join('.');
    try {
      const hosts = await port.resolveNs(zone);
      if (hosts.length === 0) continue;
      const ips: string[] = [];
      for (const host of hosts) ips.push(...await port.resolve4(host).catch(() => []));
      if (ips.length === 0) throw new Error(`no authoritative NS IP resolved for ${zone}`);
      return { zone, hosts, ips };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`no authoritative zone found for ${name}`);
}

export interface AuthoritativeCname { zone: string; nameservers: string[]; perNameserver: string[][]; values: string[] }

/** CNAME targets of `name` as seen by EACH authoritative NS; `values` = seen on all of them (normalized, no trailing dot, lowercase). */
export async function resolveCnameAuthoritative(name: string, port: ResolverPort): Promise<AuthoritativeCname> {
  const { zone, hosts, ips } = await findAuthoritativeNameservers(name, port);
  const norm = (v: string) => v.toLowerCase().replace(/\.$/, '');
  const perNameserver = await Promise.all(ips.map(ip => port.resolveCnameOn(ip, name).then(vs => vs.map(norm)).catch(() => [] as string[])));
  const values = perNameserver.length === 0 ? [] : perNameserver.reduce((acc, vs) => acc.filter(v => vs.includes(v)));
  return { zone, nameservers: hosts, perNameserver, values };
}
