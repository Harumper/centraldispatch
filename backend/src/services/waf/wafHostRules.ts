// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 4 — the WAF per domain, in ONE container per Dispatcher: a block of ModSecurity rules per domain,
 * conditioned on the request Host (the domain and its sub-names), written into REQUEST-900-EXCLUSION-RULES-BEFORE-CRS
 * (loaded after crs-setup, before the CRS rules). Per domain: the engine (On / DetectionOnly), the paranoia level and
 * anomaly thresholds, and the path-scoped exclusions. Proven on the pinned owasp/modsecurity-crs image (Part 0).
 * A domain configured INSIDE another one (sub.example.net under example.net) is carved out of the parent's match
 * (a negative Host check), so neither the parent's mode nor its exclusions leak onto it. Pure — no I/O. Every value
 * interpolated into a rule is re-validated (assertModsecSafe), as before.
 */
import { getParanoiaLevel, getAnomalyThresholds, getModSecRuleEngine, assertModsecSafe, safeComment, MODSEC_PATH_RE, MODSEC_RULE_ID_RE, MODSEC_TARGET_RE } from './wafModsecParams.js';

export interface WafDomainSettings {
  name: string;
  wafEnabled: boolean;
  wafMode: string;
  wafLevel: string;
  wafExclusions?: unknown;
}
interface Exclusion { path?: string; ruleIds?: string[]; description?: string; target?: string }

const DOMAIN_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
export const HOST_RULE_BASE = 1_100_000;
export const EXCLUSION_RULE_BASE = 1_000_000;

/** `example.net` → the Host regex matching it and its sub-names, with an optional port. */
export function hostRegex(domain: string): string {
  const name = assertModsecSafe(domain.toLowerCase(), DOMAIN_RE, 'domain');
  return `^(?:[a-z0-9-]+\\.)*${name.replace(/\./g, '\\.')}(?::\\d+)?$`;
}

/** The WAF domains strictly inside `domain` (configured separately): carved out of its match. */
const insideOf = (domain: string, all: string[]) => all.filter((n) => n !== domain && n.endsWith(`.${domain}`));

/** The rule head(s) matching a domain's requests, minus its inner WAF domains; `actions` go on the LAST rule. */
function matchChain(domain: string, inner: string[], id: number, actions: string, extra?: string): string[] {
  const head = `SecRule REQUEST_HEADERS:Host "@rx ${hostRegex(domain)}" "id:${id},phase:1,pass,nolog,t:none,t:lowercase`;
  const tail: string[] = [];
  if (inner.length) tail.push(`SecRule REQUEST_HEADERS:Host "!@rx ${inner.map(hostRegex).map((r) => `(?:${r})`).join('|')}" "t:none,t:lowercase`);
  if (extra) tail.push(extra);
  if (!tail.length) return [`${head},${actions}"`];
  return [`${head},chain"`, ...tail.map((r, i) => `  ${r}${i === tail.length - 1 ? `,${actions}` : ',chain'}"`)];
}

/** WAF lot A — `suspended`: every domain DetectionOnly (observes, never blocks), whatever its own mode. */
export function wafHostRules(domains: WafDomainSettings[], opts: { suspended?: boolean } = {}): string[] {
  const on = domains.filter((d) => d.wafEnabled).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
  const names = on.map((d) => d.name.toLowerCase());
  const lines: string[] = [];
  let hostId = HOST_RULE_BASE;
  let exclusionId = EXCLUSION_RULE_BASE;
  for (const d of on) {
    const name = d.name.toLowerCase();
    const inner = insideOf(name, names);
    const pl = getParanoiaLevel(d.wafLevel);
    const t = getAnomalyThresholds(d.wafLevel);
    const engine = opts.suspended ? 'DetectionOnly' : getModSecRuleEngine(d.wafMode);
    lines.push(`# ${safeComment(name, 'domain')} — ${engine}${opts.suspended ? ` (suspended; its mode: ${getModSecRuleEngine(d.wafMode)})` : ''}, PL${pl}${inner.length ? ` (minus ${inner.length} inner WAF domain(s))` : ''}`);
    lines.push(...matchChain(name, inner, hostId++, `ctl:ruleEngine=${engine},setvar:tx.blocking_paranoia_level=${pl},setvar:tx.detection_paranoia_level=${pl},setvar:tx.inbound_anomaly_score_threshold=${t.inbound},setvar:tx.outbound_anomaly_score_threshold=${t.outbound}`));
    for (const x of (Array.isArray(d.wafExclusions) ? d.wafExclusions : []) as Exclusion[]) {
      if (!x.path || !x.ruleIds?.length) continue;
      const urlPath = assertModsecSafe(x.path, MODSEC_PATH_RE, 'path');
      const target = x.target ? assertModsecSafe(x.target, MODSEC_TARGET_RE, 'target') : undefined;
      lines.push(`#   ${safeComment(x.description, 'Custom exclusion')}${target ? ` (target ${target})` : ''}`);
      for (const ruleId of x.ruleIds.map((r) => assertModsecSafe(r, MODSEC_RULE_ID_RE, 'ruleId'))) {
        const ctl = target ? `ctl:ruleRemoveTargetById=${ruleId};${target}` : `ctl:ruleRemoveById=${ruleId}`;
        lines.push(...matchChain(name, inner, exclusionId++, ctl, `SecRule REQUEST_URI "@beginsWith ${urlPath}" "t:none`));
      }
    }
    lines.push('');
  }
  return lines;
}
