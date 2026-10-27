// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS, lot T1 — PURE: for each service of a domain, the ordered hops Internet → edge → … → backend
 * and the state of every segment, as the generated config makes them TODAY (V-maintenant: it reads the state,
 * it builds nothing; the backend verification it shows — public roots, private CA, pin, server name, set by a cert
 * agent — is the one Track 2 brique 3 writes). Sources (recon §1):
 *  - Internet → Master: TLS ended at the Master, or SNI passthrough while TLS ends at the Dispatcher
 *    (`tlsTerminationActive`; the wish `tlsTermination` differing = a handover in progress);
 *  - Master → Dispatcher: plain HTTP on the internal Docker network (through the WAF when on) while the Master
 *    terminates; the TCP stream straight to the Dispatcher's :443 in passthrough — the WAF is BYPASSED then;
 *  - Dispatcher → backend: per junction `protocol` (http = clear, https = encrypted) and per service
 *    `insecureSkipVerify` (default false: Traefik verifies against the system roots, name from the URL);
 *  - TCP routes: `HostSNI` passthrough to the backend when `tlsEnabled` (the backend ends TLS), raw TCP otherwise —
 *    on an instance that PUBLISHES its ports: an internal Dispatcher publishes none (portBindings.ts:38) and the
 *    Master relays only HTTP and the domain's :443 passthrough, so its TCP routes are not reachable from the
 *    Internet; an instance without a TCP_PASSTHROUGH entry point gets no TCP router at all (tcpUdpRouteGenerator.ts:67);
 *  - the endpoint: local network, or remote through the VPN (`meshNodeId`), with a cert agent (Pro) or not.
 * Honest about the limit: « verified » means verification against the PUBLIC roots is requested — deduced
 * from the config, never probed (Traefik refuses the connection if the chain is not valid for that name). A
 * host no public chain can name (IP, single label, private suffix) is « unverifiable », never 🔒✔ — unless its
 * junction is verified against a private CA / a pinned certificate / a server name (brique 3), which are 🔒✔ too.
 */

/**
 * 🔒✔ verified (against the public roots) · 🔒⚠ unverified (insecureSkipVerify) · 🔒❓ unverifiable (verification
 * requested, but no public chain can name the host: IP, single label, private suffix — fails) · 🔓 clear ·
 * ⇢ passthrough · 🛡 tunnel (VPN).
 */
export type SegmentState = 'verified' | 'unverified' | 'unverifiable' | 'clear' | 'passthrough' | 'tunnel';
export type SegmentNote =
  | 'internalNetwork' // Master → WAF → Dispatcher, plain HTTP inside the Docker network
  | 'viaTunnel' // https over the VPN tunnel (encrypted twice)
  | 'backendTerminates' // TCP passthrough: the backend ends TLS with its own certificate
  | 'rawTcp' // TCP without TLS: whatever the application does itself is not visible here
  | 'privateCa' // brique 3: verified against a private CA (trust anchor)
  | 'pinned' // brique 3: verified against one pinned certificate
  | 'serverName' // brique 3: verified against a server name decoupled from the host
  | 'byAgent'; // brique 3 Part B: that name was set by the backend's cert agent (Pro)

export type NodeKind = 'internet' | 'master' | 'waf' | 'dispatcher' | 'backend';
export type CertOwner = 'CD' | 'TRAEFIK_ACME' | 'DISPATCHER' | 'UNKNOWN';

export interface TransitCert { owner: CertOwner; mode: string | null; custody: 'CENTRAL' | 'ISOLATED' | null }

export interface TransitNode {
  kind: NodeKind;
  id: string | null;
  name: string;
  /** « terminated here » (with the certificate it serves) vs « crossed ». */
  terminates: boolean;
  cert?: TransitCert;
  /** Backend only: where it lives and whether a cert agent (Pro) installs its certificate. */
  endpoint?: { location: 'lan' | 'vpn'; agent: boolean };
}

export interface TransitSegment { state: SegmentState; notes: SegmentNote[] }

export interface TransitPath {
  serviceId: string;
  serviceName: string;
  routeType: 'HTTP' | 'TCP' | 'UDP';
  /** nodes[i] → nodes[i + 1] is segments[i]. */
  nodes: TransitNode[];
  segments: TransitSegment[];
  /** The Dispatcher carries a WAF, but the stream goes past it (passthrough). */
  wafBypassed: boolean;
  /**
   * No (full) path: a UDP route (no TLS model here), a service without a backend (the edge part only), a TCP
   * route on an internal Dispatcher (not reachable from the Internet), or on an instance without a TCP entry point.
   */
  unsupported?: 'UDP' | 'noBackend' | 'tcpNotExposed' | 'tcpNoEntryPoint';
}

export interface TransitResult { handover: boolean; paths: TransitPath[]; reason?: 'noInstance' }

// --- Inputs: only what the path needs (the app's models are wider) ---
export interface TransitDomain {
  id: string; name: string; traefikId?: string | null; certMode?: string | null;
  tlsTermination?: string | null; tlsTerminationActive?: string | null; dispatcherCustody?: string | null;
}
export interface TransitInstance {
  id: string; name: string; parentId?: string | null; wafEnabled?: boolean | null; wafContainerName?: string | null;
  /** Known → a TCP route needs a TCP_PASSTHROUGH one; absent → not judged. */
  entryPoints?: Array<{ routingMode: string }> | null;
}
export interface TransitBackendJunction {
  backendId: string; port: number; protocol: string; backend?: { id: string; name: string; host: string; meshNodeId?: string | null };
  /** Brique 3: real strict bridging — the name verified and the trust anchor (absent: public roots, name = host). */
  verifyServerName?: string | null; verifyAnchor?: { kind: 'CA' | 'PIN' } | null; verifyByAgent?: boolean;
}
export interface TransitService {
  id: string; name: string; insecureSkipVerify?: boolean; backends?: TransitBackendJunction[];
  routes?: Array<{ domainId: string; type?: string; tlsEnabled?: boolean; serviceUrl?: string | null }>;
}
export interface CertInfo {
  /** Settings' Master TLS source (cert layer status) — null when unknown. */
  masterTlsSource: string | null;
  /** Backends carrying a cert agent (Pro) — absent in the core edition. */
  agentBackendIds?: ReadonlySet<string>;
}

const seg = (state: SegmentState, ...notes: SegmentNote[]): TransitSegment => ({ state, notes });
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const isIpHost = (host: string) => IPV4.test(host) || host.includes(':') || host.startsWith('[');
/** Special-use / private suffixes: no public CA issues for them (RFC 6761/6762/8375, de-facto LAN TLDs). */
const PRIVATE_SUFFIX = /\.(local|lan|home|internal|intranet|private|corp|localdomain|localhost|home\.arpa|test|example|invalid)$/i;
/**
 * Track 1 lot 4 — a host no public chain can ever name: an IP, a single label (`nas`, a Docker container
 * name), a private suffix. Verifying it against the public roots cannot succeed → « unverifiable », never 🔒✔.
 */
export const noPublicName = (host: string): boolean => {
  const h = host.replace(/\.$/, '');
  return isIpHost(h) || !h.includes('.') || PRIVATE_SUFFIX.test(h);
};

function masterCert(domain: TransitDomain, info: CertInfo): TransitCert {
  const source = info.masterTlsSource;
  if (source === 'CD_FILES') return { owner: 'CD', mode: domain.certMode ?? null, custody: 'CENTRAL' };
  if (source === 'TRAEFIK_ACME') return { owner: 'TRAEFIK_ACME', mode: domain.certMode ?? null, custody: 'ISOLATED' };
  return { owner: 'UNKNOWN', mode: domain.certMode ?? null, custody: null };
}

function dispatcherCert(domain: TransitDomain): TransitCert {
  const central = domain.dispatcherCustody === 'CENTRAL';
  return { owner: central ? 'CD' : 'DISPATCHER', mode: domain.certMode ?? null, custody: central ? 'CENTRAL' : 'ISOLATED' };
}

const instanceNode = (kind: 'master' | 'dispatcher', i: TransitInstance, cert?: TransitCert): TransitNode =>
  ({ kind, id: i.id, name: i.name, terminates: !!cert, ...(cert ? { cert } : {}) });

/** The edge part (Internet → … → the node that talks to the backend) for an HTTP route. */
function httpEdge(domain: TransitDomain, owner: TransitInstance, master: TransitInstance | null, info: CertInfo) {
  const nodes: TransitNode[] = [{ kind: 'internet', id: null, name: 'Internet', terminates: false }];
  const segments: TransitSegment[] = [];
  if (!master) { // the owner IS the edge (a Master serving the domain itself)
    nodes.push(instanceNode('master', owner, masterCert(domain, info)));
    segments.push(seg('verified'));
    return { nodes, segments, wafBypassed: false };
  }
  const waf = !!(owner.wafEnabled && owner.wafContainerName);
  if (domain.tlsTerminationActive === 'DISPATCHER') { // SNI passthrough: the Master only relays the TCP stream
    nodes.push(instanceNode('master', master), instanceNode('dispatcher', owner, dispatcherCert(domain)));
    segments.push(seg('passthrough'), seg('passthrough'));
    return { nodes, segments, wafBypassed: waf };
  }
  nodes.push(instanceNode('master', master, masterCert(domain, info)));
  segments.push(seg('verified'));
  if (waf) { nodes.push({ kind: 'waf', id: owner.id, name: owner.wafContainerName!, terminates: false }); segments.push(seg('clear', 'internalNetwork')); }
  nodes.push(instanceNode('dispatcher', owner));
  segments.push(seg('clear', 'internalNetwork'));
  return { nodes, segments, wafBypassed: false };
}

function backendNode(j: TransitBackendJunction, info: CertInfo): TransitNode {
  const b = j.backend;
  return {
    kind: 'backend', id: j.backendId, name: b ? `${b.host}:${j.port}` : `${j.backendId}:${j.port}`, terminates: false,
    endpoint: { location: b?.meshNodeId ? 'vpn' : 'lan', agent: !!info.agentBackendIds?.has(j.backendId) },
  };
}

/** The last hop of an HTTP route: the junction's scheme, the service's verification flag, the VPN. */
function backendSegment(j: TransitBackendJunction, service: TransitService): TransitSegment {
  const vpn = !!j.backend?.meshNodeId;
  if (j.protocol.toLowerCase() !== 'https') return vpn ? seg('tunnel') : seg('clear');
  const notes: SegmentNote[] = vpn ? ['viaTunnel'] : [];
  if (service.insecureSkipVerify) return seg('unverified', ...notes);
  // Brique 3: a trust anchor verifies whatever the name (private CA or pinned certificate); a server name replaces the host
  if (j.verifyAnchor) return seg('verified', ...notes, j.verifyAnchor.kind === 'PIN' ? 'pinned' : 'privateCa');
  const name = j.verifyServerName || j.backend?.host;
  return seg(name && noPublicName(name) ? 'unverifiable' : 'verified', ...notes, ...(j.verifyServerName ? ['serverName' as const] : []), ...(j.verifyByAgent ? ['byAgent' as const] : []));
}

function httpPaths(domain: TransitDomain, service: TransitService, owner: TransitInstance, master: TransitInstance | null, info: CertInfo): TransitPath[] {
  const edge = httpEdge(domain, owner, master, info);
  const base = { serviceId: service.id, serviceName: service.name, routeType: 'HTTP' as const, wafBypassed: edge.wafBypassed };
  const junctions = service.backends ?? [];
  if (junctions.length === 0) return [{ ...base, nodes: edge.nodes, segments: edge.segments, unsupported: 'noBackend' }];
  // The Dispatcher (or the Master serving alone) talks to each backend: one path per junction.
  return junctions.map((j) => ({ ...base, nodes: [...edge.nodes, backendNode(j, info)], segments: [...edge.segments, backendSegment(j, service)] }));
}

/** TCP: HostSNI passthrough to the backend when TLS is on (the backend terminates), raw TCP otherwise — on a published instance only. */
function tcpPath(service: TransitService, owner: TransitInstance, tlsEnabled: boolean, target: string): TransitPath {
  const base = { serviceId: service.id, serviceName: service.name, routeType: 'TCP' as const, wafBypassed: false };
  if (owner.parentId) return { ...base, nodes: [], segments: [], unsupported: 'tcpNotExposed' };
  if (owner.entryPoints && !owner.entryPoints.some((e) => e.routingMode === 'TCP_PASSTHROUGH')) return { ...base, nodes: [], segments: [], unsupported: 'tcpNoEntryPoint' };
  const end: TransitNode = { kind: 'backend', id: null, name: target, terminates: tlsEnabled, endpoint: { location: 'lan', agent: false } };
  const hop = tlsEnabled ? seg('passthrough', 'backendTerminates') : seg('clear', 'rawTcp');
  return {
    ...base,
    nodes: [{ kind: 'internet', id: null, name: 'Internet', terminates: false }, instanceNode('master', owner), end],
    segments: [hop, hop],
  };
}

export function transitPath(domain: TransitDomain, services: readonly TransitService[], instances: readonly TransitInstance[], info: CertInfo): TransitResult {
  const handover = !!domain.tlsTermination && !!domain.tlsTerminationActive && domain.tlsTermination !== domain.tlsTerminationActive;
  const owner = instances.find((i) => i.id === domain.traefikId);
  if (!owner) return { handover, paths: [], reason: 'noInstance' };
  const master = owner.parentId ? instances.find((i) => i.id === owner.parentId) ?? null : null;
  const paths: TransitPath[] = [];
  for (const service of services) {
    const route = service.routes?.find((r) => r.domainId === domain.id);
    if (!route) continue;
    const type = route.type ?? 'HTTP';
    if (type === 'UDP') paths.push({ serviceId: service.id, serviceName: service.name, routeType: 'UDP', nodes: [], segments: [], wafBypassed: false, unsupported: 'UDP' });
    else if (type === 'TCP') paths.push(tcpPath(service, owner, route.tlsEnabled !== false, route.serviceUrl ?? service.name));
    else paths.push(...httpPaths(domain, service, owner, master, info));
  }
  return { handover, paths };
}

/**
 * Vue transit, lot T2 — the segments that make the axis B hole visible (what to prioritise): encrypted but
 * not verified (🔒⚠), verification likely failing (🔒❓), and clear text AFTER TLS was ended (🔓 once a node
 * terminated — inside the Docker network or to the backend). Indexes into `path.segments`.
 */
export function axisBGaps(path: TransitPath): number[] {
  const gaps: number[] = [];
  let terminated = false;
  path.segments.forEach((s, i) => {
    if (path.nodes[i]?.terminates) terminated = true;
    if (s.state === 'unverified' || s.state === 'unverifiable' || (terminated && s.state === 'clear')) gaps.push(i);
  });
  return gaps;
}
