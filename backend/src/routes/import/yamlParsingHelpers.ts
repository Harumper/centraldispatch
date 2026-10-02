// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * YAML Import — Parsing & Processing Helpers
 *
 * Pure functions for parsing hostnames, targets, and grouping
 * YAML entries by domain before database operations.
 */

// -----------------------------------------------
// Types
// -----------------------------------------------

export interface DomainParts {
  subdomain: string;
  domain: string;
}

export interface TargetInfo {
  protocol: string;
  host: string;
  port: number;
}

export interface YamlEntry {
  domain?: string;
  target?: string;
  option?: string;
  websockets?: boolean;
  websocket?: boolean;
}

export interface ParsedEntry {
  name: string;
  fullDomain: string;
  subdomain: string;
  target: string;
  targetInfo: TargetInfo;
  option: string | undefined;
  insecure: boolean;
  websocket: boolean;
}

export interface ImportResultItem {
  name?: string;
  id?: string;
  created?: boolean;
  existing?: boolean;
  dryRun?: boolean;
  wouldCreate?: boolean;
  isLocal?: boolean;
  provider?: string;
  certificateType?: string;
  host?: string;
  port?: number;
  domain?: string;
  target?: string;
  error?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface ImportResults {
  domains: ImportResultItem[];
  services: ImportResultItem[];
  routes: ImportResultItem[];
  errors: ImportResultItem[];
  skipped: ImportResultItem[];
}

// -----------------------------------------------
// Parsing functions
// -----------------------------------------------

/**
 * Parse domain from full hostname
 * e.g., "dev-admin.demo.lan" -> { subdomain: "dev-admin", domain: "demo.lan" }
 */
export function parseDomainParts(hostname: string): DomainParts {
  const parts = hostname.split('.');
  if (parts.length < 2) {
    return { subdomain: '@', domain: hostname };
  }

  const lastTwo = parts.slice(-2).join('.');
  const lastThree = parts.slice(-3).join('.');

  // Common 2-level TLDs
  const twoLevelTlds = ['co.uk', 'com.au', 'co.nz', 'org.uk'];

  if (twoLevelTlds.includes(lastTwo) && parts.length > 3) {
    return {
      subdomain: parts.slice(0, -3).join('.') || '@',
      domain: lastThree
    };
  }

  if (parts.length === 2) {
    return { subdomain: '@', domain: hostname };
  }

  return {
    subdomain: parts.slice(0, -2).join('.'),
    domain: lastTwo
  };
}

/**
 * Parse target URL to extract host, port, protocol
 */
export function parseTarget(target: string): TargetInfo | null {
  try {
    const url = new URL(target);
    return {
      protocol: url.protocol.replace(':', ''),
      host: url.hostname,
      port: parseInt(url.port) || (url.protocol === 'https:' ? 443 : 80)
    };
  } catch {
    const match = target.match(/^(https?):\/\/([^:/]+):?(\d+)?/);
    if (match) {
      return {
        protocol: match[1],
        host: match[2],
        port: parseInt(match[3]) || (match[1] === 'https' ? 443 : 80)
      };
    }
    return null;
  }
}

// -----------------------------------------------
// Grouping
// -----------------------------------------------

/**
 * Validate and group raw YAML entries by domain name.
 * Invalid entries are pushed into `results.errors`.
 */
export function groupEntriesByDomain(
  parsed: Record<string, YamlEntry>,
  results: ImportResults
): Record<string, ParsedEntry[]> {
  const domainGroups: Record<string, ParsedEntry[]> = {};

  for (const [name, entry] of Object.entries(parsed)) {
    if (!entry.domain || !entry.target) {
      results.errors.push({ name, error: 'Missing domain or target' });
      continue;
    }

    const { subdomain, domain } = parseDomainParts(entry.domain);
    const targetInfo = parseTarget(entry.target);

    if (!targetInfo) {
      results.errors.push({ name, error: 'Invalid target URL' });
      continue;
    }

    if (!domainGroups[domain]) {
      domainGroups[domain] = [];
    }

    domainGroups[domain].push({
      name,
      fullDomain: entry.domain,
      subdomain,
      target: entry.target,
      targetInfo,
      option: entry.option,
      insecure: entry.option === 'insecureTransport',
      websocket: entry.websockets === true || entry.websocket === true
    });
  }

  return domainGroups;
}

/**
 * Build the summary object from import results.
 */
export function buildSummary(results: ImportResults) {
  return {
    domainsCreated: results.domains.filter((d) => d.created).length,
    domainsExisting: results.domains.filter((d) => d.existing).length,
    servicesCreated: results.services.filter((s) => s.created).length,
    servicesExisting: results.services.filter((s) => s.existing).length,
    routesCreated: results.routes.filter((r) => r.created).length,
    skipped: results.skipped.length,
    errors: results.errors.length
  };
}
