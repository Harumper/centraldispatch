/**
 * Defensive parser for the RAW docker logs returned by GET /waf/logs
 * (nginx + ModSecurity container, one line per matched rule — no
 * per-request correlation; structured events server-side = post-v1 debt).
 *
 * Every extraction is best-effort: a ModSecurity line that matches nothing
 * still becomes an event carrying its raw text — lines are never dropped.
 * The OUTPUT is plain strings only; rendering must keep them as text nodes
 * (logged attack payloads must never be interpreted as HTML).
 */

export interface WafEvent {
  /** Human-ish timestamp (docker RFC3339 prefix, trimmed to the second). */
  timestamp?: string;
  clientIp?: string;
  ruleIds: string[];
  msg?: string;
  severity?: string;
  uri?: string;
  /** True for "Access denied" lines (BLOCK), false for warnings (DETECT). */
  denied: boolean;
  raw: string;
}

const DOCKER_TS = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})[\d.]*Z?\s*/;
const CLIENT_IP = /\[client ([^\]]+)\]/;
const RULE_ID = /\[id "(\d+)"\]/g;
const MSG = /\[msg "([^"]*)"\]/;
const SEVERITY = /\[severity "([^"]*)"\]/;
const URI = /\[uri "([^"]*)"\]/;

export function parseWafEvents(rawLogs: string): WafEvent[] {
  if (!rawLogs) return [];
  const events: WafEvent[] = [];

  for (const line of rawLogs.split('\n')) {
    if (!line.includes('ModSecurity')) continue;

    const tsMatch = line.match(DOCKER_TS);
    const body = tsMatch ? line.slice(tsMatch[0].length) : line;
    const ruleIds: string[] = [];
    for (const m of body.matchAll(RULE_ID)) ruleIds.push(m[1]);

    events.push({
      timestamp: tsMatch ? `${tsMatch[1]} ${tsMatch[2]}` : undefined,
      clientIp: body.match(CLIENT_IP)?.[1],
      ruleIds,
      msg: body.match(MSG)?.[1],
      severity: body.match(SEVERITY)?.[1],
      uri: body.match(URI)?.[1],
      denied: /Access denied/i.test(body),
      raw: body,
    });
  }
  return events;
}
