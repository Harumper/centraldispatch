// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the Master side of a domain terminated by its Dispatcher. No HTTP router, no certificate,
 * no key on the Master for it:
 *  - :443 — a TCP router `HostSNI(name) || HostSNIRegexp(*.name)` with `tls.passthrough` on the
 *    Master's HTTPS entry points. Traefik matches TCP routers by SNI BEFORE its HTTP routers on the
 *    same entry point, so the Master keeps terminating every other domain there (SNI isolation).
 *    The stream goes to the Dispatcher's :443 wrapped in PROXY protocol v2: the Dispatcher sees the
 *    real client address (lan-only stays meaningful there).
 *  - :80 — every request for the domain is handed to the Dispatcher as is (its ACME HTTP-01
 *    challenge, its forceHttps, its www redirect), at a priority above the Master's own ACME router
 *    (files mode) and every redirect — nothing of the Master's L7 applies to the domain.
 * Lot C2: every name in a rule is validated and lower-cased (a domain imported from YAML could carry
 * regex metacharacters into HostSNIRegexp); the hosts custom.yml routes under the domain are carved
 * out like the nested domains (else the SNI router would capture them before their HTTP router).
 */
import yaml from 'js-yaml';
import { domainSlug } from '../naming.js';
import { ACME_ROUTER_PRIORITY } from '../../certSocle/master/fileTls.js';
import { dispatcherHttpsPort } from './termination.js';
import type { DynamicConfigMutable } from '../dynamicConfigGenerator.js';

/** Above the files-mode ACME router: the Dispatcher answers its own HTTP-01 challenges. */
export const PASSTHROUGH_HTTP_PRIORITY = ACME_ROUTER_PRIORITY + 1000;
export const PROXY_V2_TRANSPORT = 'cd-proxy-v2';
/** The Master's :80 routers handing a domain to its Dispatcher — its error pages skip them (the Dispatcher brands). */
export const PASSTHROUGH_HTTP_PREFIX = 'dispatch-';

interface PassthroughChild { containerName: string; entryPoints?: Array<{ name?: string; port: number; routingMode: string }> | null }
interface EmitContext {
  childServiceName: string; httpEntryPoints: string[]; httpsEntryPoints: string[];
  /** Every domain name the Master routes (its own and its children's) — the nested ones are carved out. */
  scopeNames?: string[];
  /** Lot C2: false while the domain is handed BACK to the Master — its :80 is the Master's again (redirects, HTTP-01). */
  withHttp?: boolean;
}

export const tcpServiceName = (child: { containerName: string }) => `tcp-dispatcher-${child.containerName}`;

const HOST = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** A host name fit for a rule: trimmed, lower-cased, no trailing dot, letters/digits/hyphens/dots only — else null. */
export function safeHostName(raw: unknown): string | null {
  const n = String(raw ?? '').trim().toLowerCase().replace(/\.$/, '');
  return HOST.test(n) ? n : null;
}

type RouterMap = Record<string, { rule?: unknown }> | undefined;
/** The hosts custom.yml routes (Host / HostSNI of its HTTP and TCP routers), validated; [] when unreadable. */
export function customConfigHosts(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  let doc: { http?: { routers?: RouterMap }; tcp?: { routers?: RouterMap } } | null;
  try { doc = yaml.load(raw) as typeof doc; } catch { return []; }
  const rules = [...Object.values(doc?.http?.routers ?? {}), ...Object.values(doc?.tcp?.routers ?? {})].map((r) => String(r?.rule ?? ''));
  const hosts = rules.flatMap((rule) => [...rule.matchAll(/\bHost(?:SNI)?\(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/`([^`]+)`/g)].map((v) => safeHostName(v[1]))));
  return [...new Set(hosts.filter((h): h is string => !!h))];
}

const esc = (name: string) => name.replace(/\./g, '[.]'); // names are validated (safeHostName): dots are the only metacharacter left
const apexAndSubs = (fn: 'Host' | 'HostSNI', name: string) => `${fn}(\`${name}\`) || ${fn}Regexp(\`^[a-z0-9.-]+[.]${esc(name)}$\`)`;

/**
 * The apex and every sub-domain of `name` — MINUS every other domain declared under it (`shop.x`
 * next to `x`) and its sub-domains: such a domain has its own termination (the Master's routers, or
 * its own passthrough) and must never be captured by this one's wildcard (SNI isolation).
 */
export function hostRule(fn: 'Host' | 'HostSNI', name: string, scopeNames: string[] = []): string {
  const valid = scopeNames.map(safeHostName).filter((n): n is string => !!n);
  const nested = [...new Set(valid.filter((n) => n !== name && n.endsWith(`.${name}`)))].sort();
  if (!nested.length) return apexAndSubs(fn, name);
  return `(${apexAndSubs(fn, name)})${nested.map((n) => ` && !(${apexAndSubs(fn, n)})`).join('')}`;
}

function ensureTcpService(config: DynamicConfigMutable, child: PassthroughChild): string {
  const name = tcpServiceName(child);
  const tcp = config.tcp as DynamicConfigMutable['tcp'] & { serversTransports?: Record<string, unknown> };
  tcp.serversTransports = { ...(tcp.serversTransports ?? {}), [PROXY_V2_TRANSPORT]: { proxyProtocol: { version: 2 } } };
  (tcp.services as Record<string, unknown>)[name] = {
    loadBalancer: { servers: [{ address: `${child.containerName}:${dispatcherHttpsPort(child as never)}` }], serversTransport: PROXY_V2_TRANSPORT },
  };
  return name;
}

export function emitPassthroughDomain(config: DynamicConfigMutable, domain: { name: string }, child: PassthroughChild, ctx: EmitContext): void {
  const name = safeHostName(domain.name);
  if (!name) { console.error(`[DispatcherTls] domain "${domain.name}" is not a valid host name — no passthrough emitted for it`); return; }
  const slug = domainSlug(name);
  config.tcp.routers[`tcp-${slug}-sni`] = {
    rule: hostRule('HostSNI', name, ctx.scopeNames),
    service: ensureTcpService(config, child),
    entryPoints: ctx.httpsEntryPoints.length > 0 ? ctx.httpsEntryPoints : ['websecure'],
    tls: { passthrough: true },
  };
  if (ctx.httpEntryPoints.length === 0 || ctx.withHttp === false) return;
  config.http.routers[`${PASSTHROUGH_HTTP_PREFIX}${slug}-http`] = {
    rule: hostRule('Host', name, ctx.scopeNames),
    service: ctx.childServiceName,
    entryPoints: ctx.httpEntryPoints,
    priority: PASSTHROUGH_HTTP_PRIORITY,
  };
}

/**
 * Lot C2 — while a domain is handed TO its Dispatcher (the Master still terminates it), the Dispatcher
 * obtains its certificate: its HTTP-01 challenges must reach it, the rest of :80 stays the Master's.
 */
export function emitChallengeHandover(config: DynamicConfigMutable, domain: { name: string }, ctx: EmitContext): void {
  const name = safeHostName(domain.name);
  if (!name || ctx.httpEntryPoints.length === 0) return;
  config.http.routers[`${PASSTHROUGH_HTTP_PREFIX}${domainSlug(name)}-acme`] = {
    rule: `(${hostRule('Host', name, ctx.scopeNames)}) && PathPrefix(\`/.well-known/acme-challenge/\`)`,
    service: ctx.childServiceName,
    entryPoints: ctx.httpEntryPoints,
    priority: PASSTHROUGH_HTTP_PRIORITY,
  };
}
