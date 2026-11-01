// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot passthrough (option B), P2 — the matrix of a host whose PUBLIC TLS the backend terminates (`Route.tlsPassthrough`:
 * a TCP router `HostSNI(host)` + `tls.passthrough` on the HTTPS :443 entry point of the instance that terminates).
 * A guard SEPARATE from the termination guards (validateTermination is not touched; `tlsTermination` gains no value):
 * pure, it says why a host cannot be passed through — the write refuses on it, the generation (P3) re-reads it.
 *
 * Refused: WAF on the domain (the stream stays encrypted to the backend: ModSecurity would see nothing); no agent
 * attached to the domain, or no https junction from the route's service to that agent's backend (the internal hop the
 * Master falls back to during a handover); a domain on a Dispatcher whose termination is the Master's (the Master would
 * have to reach the backend's network); a domain on a STANDALONE Dispatcher (no Master: it never ends a domain's TLS by
 * this mechanism — the flag would stay without effect). Also refused because SNI routes a HOST, not a path: a non-HTTP route, a route
 * without TLS, a wildcard host, a path prefix, a host shared with another route. Valid: forceHttps (:80 stays CD's),
 * lan-only (an L4 ipAllowList, P3), a Dispatcher-terminated domain, a domain served by the Master alone.
 */

export type PassthroughBlocker =
  | 'NO_INSTANCE' | 'NOT_HTTP' | 'NO_TLS' | 'WILDCARD_HOST' | 'PATH_PREFIX' | 'HOST_SHARED'
  | 'WAF' | 'NO_AGENT' | 'NO_HTTPS_JUNCTION' | 'MASTER_ON_DISPATCHER' | 'STANDALONE_DISPATCHER';

export interface PassthroughContext {
  route: { id: string; type: string; subdomain: string; pathPrefix: string | null; tlsEnabled: boolean };
  domain: {
    wafEnabled: boolean; tlsTermination: string; certificateType: string;
    /** The instance serving the domain (null: none). */
    traefik: { role: string; parentId: string | null } | null;
    /** The other ENABLED routes of the domain (their host decides HOST_SHARED). */
    otherRoutes: Array<{ subdomain: string }>;
  };
  /** Backends of the live (non-revoked) agents attached to the domain (AgentDeployment.domainId). */
  agentBackendIds: string[];
  /** The route service's junctions. */
  junctions: Array<{ backendId: string; protocol: string }>;
}

export const PASSTHROUGH_MESSAGES: Record<PassthroughBlocker, string> = {
  NO_INSTANCE: 'the domain is served by no Traefik instance',
  NOT_HTTP: 'only an HTTP route can be passed through (a TCP route already is)',
  NO_TLS: 'the route has no TLS (or the domain no certificate)',
  WILDCARD_HOST: 'a wildcard host cannot be passed through: one host per router',
  PATH_PREFIX: 'a path prefix cannot be passed through: SNI routes a host, not a path',
  HOST_SHARED: 'another route serves the same host: the passthrough would capture it',
  WAF: 'the WAF is on for the domain: the stream stays encrypted to the backend, ModSecurity would see nothing',
  NO_AGENT: 'no certificate agent is attached to the domain (Termination tab)',
  NO_HTTPS_JUNCTION: "the route's service has no https junction to the agent's backend (the internal hop of a handover)",
  MASTER_ON_DISPATCHER: "the domain is on a Dispatcher and its TLS ends at the Master: the Master would have to reach the backend's network",
  STANDALONE_DISPATCHER: 'the domain is on a standalone Dispatcher (no Master): its TLS is never ended there by this mechanism',
};

const isWildcard = (sub: string) => sub === '*' || sub.startsWith('*.');

/** Why this host cannot be passed through ([] = it can). Never touches the termination state: it only reads it. */
export function passthroughBlockers(ctx: PassthroughContext): PassthroughBlocker[] {
  const { route, domain } = ctx;
  const out: PassthroughBlocker[] = [];
  if (!domain.traefik) out.push('NO_INSTANCE');
  if (route.type !== 'HTTP') out.push('NOT_HTTP');
  if (!route.tlsEnabled || domain.certificateType === 'NONE') out.push('NO_TLS');
  if (isWildcard(route.subdomain)) out.push('WILDCARD_HOST');
  if (route.pathPrefix) out.push('PATH_PREFIX');
  if (domain.otherRoutes.some((r) => r.subdomain === route.subdomain)) out.push('HOST_SHARED');
  if (domain.wafEnabled) out.push('WAF');
  if (ctx.agentBackendIds.length === 0) out.push('NO_AGENT');
  else if (!ctx.junctions.some((j) => j.protocol === 'https' && ctx.agentBackendIds.includes(j.backendId))) out.push('NO_HTTPS_JUNCTION');
  if (domain.traefik?.role === 'DISPATCHER' && !domain.traefik.parentId) out.push('STANDALONE_DISPATCHER');
  else if (domain.traefik?.role === 'DISPATCHER' && domain.tlsTermination !== 'DISPATCHER') out.push('MASTER_ON_DISPATCHER');
  return out;
}
