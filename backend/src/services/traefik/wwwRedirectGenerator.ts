// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WWW Redirect Generator
 * Generates WWW redirect routers and middleware for a domain.
 * Handles APEX_TO_WWW (domain.com -> www.domain.com)
 * and WWW_TO_APEX (www.domain.com -> domain.com)
 */

import type { DynamicConfigMutable } from './dynamicConfigGenerator.js';
import { domainSlug as domainSlugOf } from './naming.js';
import { HTTP_RESOLVER, isPerHostDomain, resolverForDomain } from './acmeModes.js';

/**
 * Priority of the www redirect routers. Content routers use `route.priority || 0`
 * and 0 means "rule length" for Traefik (≥ 19 for any Host()), so the former
 * fixed value 10 always LOST to the content route off master and the redirect
 * never fired. 10000 beats any generated rule length (< 1000 chars) and stays
 * far below Traefik's reserved range (MaxInt32 − 1000). Master routing (1 / −10)
 * is unaffected: it was already below the old value.
 */
export const WWW_REDIRECT_PRIORITY = 10000;

/** Domain object relevant to WWW redirect generation */
interface DomainForWwwRedirect {
  name: string;
  wwwRedirect: string | null;
  certificateType: string;
  wildcardSans: string[];
  /** A3: HTTP_PER_HOST → the -https redirect router derives its own cert (no wildcard). */
  certMode?: string | null;
  routes: Array<{ id: string; name: string }>;
}

/**
 * Generate WWW redirect routers and middleware for a domain
 * @param config - The dynamic config object to mutate
 * @param domain - The domain object
 * @param httpEntryPoints - HTTP entry point names
 * @param httpsEntryPoints - HTTPS entry point names (empty on an internal dispatcher → no -https router)
 * @param serviceName - Existing service name to attach to redirect routers
 */
export function generateWwwRedirect(
  config: DynamicConfigMutable,
  domain: DomainForWwwRedirect,
  httpEntryPoints: string[],
  httpsEntryPoints: string[],
  serviceName: string | null,
  hubProvider?: string | null
): void {
  if (!domain.wwwRedirect || domain.wwwRedirect === 'NONE') {
    return;
  }

  const domainSlug: string = domainSlugOf(domain.name);
  let sourceHost: string;
  let targetHost: string;

  if (domain.wwwRedirect === 'APEX_TO_WWW') {
    sourceHost = domain.name;
    targetHost = `www.${domain.name}`;
  } else if (domain.wwwRedirect === 'WWW_TO_APEX') {
    sourceHost = `www.${domain.name}`;
    targetHost = domain.name;
  } else {
    return;
  }

  const escapedSource: string = sourceHost.replace(/\./g, '[.]');

  // Create redirect middleware
  const middlewareName: string = `redirect-www-${domainSlug}`;
  config.http.middlewares[middlewareName] = {
    redirectRegex: {
      regex: `^https?://${escapedSource}(.*)`,
      replacement: `https://${targetHost}\${1}`,
      permanent: true
    }
  };

  // We need a service to attach to the routers - use noop or existing service
  // Traefik requires a service even with redirect middleware, use the provided one or create a noop
  const redirectServiceName: string = serviceName || `noop-www-${domainSlug}`;
  if (!serviceName) {
    config.http.services[redirectServiceName] = {
      loadBalancer: {
        servers: [{ url: 'http://127.0.0.1' }]
      }
    };
  }

  // ACME challenge exclusion for Let's Encrypt
  const acmeExclusion: string = ' && !PathPrefix(`/.well-known/acme-challenge/`)';

  // TLS config: the domain's wildcard certificate (DNS_WILDCARD), or — per-host mode —
  // a certificate derived from Host(sourceHost) on the HTTP-01 resolver.
  const tlsConfig: Record<string, unknown> = isPerHostDomain(domain)
    ? { certResolver: HTTP_RESOLVER }
    : {
      certResolver: resolverForDomain(domain, hubProvider),
      domains: [{
        main: domain.name,
        sans: [
          `*.${domain.name}`,
          ...(domain.wildcardSans || [])
        ]
      }]
    };

  // HTTPS router for redirect — only where an HTTPS entrypoint exists (Master,
  // standalone dispatcher). Internal dispatchers get none: the -http router is
  // enough since TLS terminates at the Master.
  if (httpsEntryPoints.length > 0) {
    config.http.routers[`redirect-www-${domainSlug}-https`] = {
      rule: `Host(\`${sourceHost}\`)${acmeExclusion}`,
      entryPoints: httpsEntryPoints,
      middlewares: [middlewareName],
      service: redirectServiceName,
      tls: tlsConfig,
      priority: WWW_REDIRECT_PRIORITY
    };
  }

  // HTTP router for redirect (if HTTP entry points exist)
  if (httpEntryPoints.length > 0) {
    config.http.routers[`redirect-www-${domainSlug}-http`] = {
      rule: `Host(\`${sourceHost}\`)${acmeExclusion}`,
      entryPoints: httpEntryPoints,
      middlewares: [middlewareName],
      service: redirectServiceName,
      priority: WWW_REDIRECT_PRIORITY
    };
  }
}
