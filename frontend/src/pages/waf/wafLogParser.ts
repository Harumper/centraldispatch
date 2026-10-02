// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Parser for GET /waf/logs — ModSecurity v3 JSON audit log (verified on the
 * real prod image, C7 v2): ONE JSON object per line, shape
 * `{"transaction": {client_ip, time_stamp, unique_id, is_interrupted,
 *   request:{method,uri}, response:{http_code}, messages:[{message,
 *   details:{ruleId, data, severity, match, tags…}}]}}`.
 * `is_interrupted` = the verdict (true only in BLOCK mode); severity is a
 * NUMERIC string ('2'=CRITICAL…); the inbound anomaly total lives in the
 * 949110 message ("Total Score: N"), its threshold in that rule's match.
 *
 * The legacy nginx error-log text format is kept as a fallback (mixed logs),
 * and a truncated/invalid transaction line degrades to a raw event — lines
 * are never dropped, parsing never throws.
 * OUTPUT is plain strings: rendering must keep them as text nodes (logged
 * attack payloads must never be interpreted as HTML).
 */

export interface WafRuleHit {
  ruleId?: string;
  msg?: string;
  /** Human label (CRITICAL/ERROR/WARNING/NOTICE…), mapped from the numeric code. */
  severity?: string;
  /** Matched data — contains the incriminated parameter (e.g. "… within ARGS:id"). */
  data?: string;
  /** Scoring/evaluation rules (anomaly totals) — excluded from severity counters. */
  isScore: boolean;
}

export interface WafEvent {
  /** Source text as logged (ModSecurity `time_stamp` in the WAF container's clock, or the Docker prefix). Display uses `timestampIso`. */
  timestamp?: string;
  /** Unambiguous UTC instant (ISO 8601, Z): the Docker log prefix when present, else `time_stamp` read as UTC (the WAF container runs without TZ). */
  timestampIso?: string;
  clientIp?: string;
  method?: string;
  uri?: string;
  httpCode?: number;
  uniqueId?: string;
  anomalyScore?: number;
  anomalyThreshold?: number;
  /** Blocked (is_interrupted / 403) vs merely detected (DetectionOnly). */
  denied: boolean;
  rules: WafRuleHit[];
  raw: string;
}

const SEVERITY_LABELS: Record<string, string> = {
  '0': 'EMERGENCY', '1': 'ALERT', '2': 'CRITICAL', '3': 'ERROR',
  '4': 'WARNING', '5': 'NOTICE', '6': 'INFO', '7': 'DEBUG',
};

interface ModSecMessage {
  message?: string;
  details?: { ruleId?: string; data?: string; severity?: string; match?: string };
}
interface ModSecTransaction {
  client_ip?: string; time_stamp?: string; unique_id?: string; is_interrupted?: boolean;
  request?: { method?: string; uri?: string };
  response?: { http_code?: number };
  messages?: ModSecMessage[];
}

const MONTHS: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** Docker `timestamps:true` prefix — RFC 3339 in UTC. */
const DOCKER_ISO = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s*/;

/**
 * ModSecurity `time_stamp` ("Thu Jul  2 18:51:30 2026") carries no zone: it is
 * the container's clock, UTC for the managed WAF image (no TZ set). Read as UTC.
 */
export function modSecTimestampToIso(ts: string | undefined): string | undefined {
  const m = ts?.trim().match(/^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})$/);
  if (!m) return undefined;
  const month = MONTHS[m[1]];
  if (month === undefined) return undefined;
  const d = new Date(Date.UTC(Number(m[6]), month, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function parseJsonLine(line: string, dockerIso?: string): WafEvent | null {
  let t: ModSecTransaction;
  try {
    t = (JSON.parse(line) as { transaction?: ModSecTransaction }).transaction ?? {};
  } catch {
    // Truncated/partial transaction line: degrade to a raw event, never drop.
    return line.includes('"transaction"')
      ? { denied: false, rules: [], raw: line }
      : null;
  }

  const rules: WafRuleHit[] = (t.messages ?? []).map(m => ({
    ruleId: m.details?.ruleId,
    msg: m.message,
    severity: m.details?.severity !== undefined ? SEVERITY_LABELS[m.details.severity] ?? m.details.severity : undefined,
    data: m.details?.data || undefined,
    isScore: /Anomaly Score/i.test(m.message ?? ''),
  }));

  // Inbound anomaly total + threshold, from the 949110 evaluation message.
  const inbound = (t.messages ?? []).find(m => /Inbound Anomaly Score/i.test(m.message ?? ''));
  const anomalyScore = inbound ? Number(inbound.message?.match(/Total Score: (\d+)/)?.[1]) || undefined : undefined;
  const anomalyThreshold = inbound ? Number(inbound.details?.match?.match(/parameter `(\d+)'/)?.[1]) || undefined : undefined;

  return {
    timestamp: t.time_stamp,
    timestampIso: dockerIso ?? modSecTimestampToIso(t.time_stamp),
    clientIp: t.client_ip,
    method: t.request?.method,
    uri: t.request?.uri,
    httpCode: t.response?.http_code,
    uniqueId: t.unique_id,
    anomalyScore,
    anomalyThreshold,
    denied: t.is_interrupted === true || t.response?.http_code === 403,
    rules,
    raw: line,
  };
}

// Legacy nginx error-log format (pre-JSON / mixed logs) — one line per rule.
const DOCKER_TS = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})[\d.]*Z?\s*/;
function parseTextLine(line: string): WafEvent | null {
  if (!line.includes('ModSecurity')) return null;
  const tsMatch = line.match(DOCKER_TS);
  const body = tsMatch ? line.slice(tsMatch[0].length) : line;
  const msg = body.match(/\[msg "([^"]*)"\]/)?.[1];
  return {
    timestamp: tsMatch ? `${tsMatch[1]} ${tsMatch[2]}` : undefined,
    timestampIso: tsMatch ? `${tsMatch[1]}T${tsMatch[2]}Z` : undefined,
    clientIp: body.match(/\[client ([^\]]+)\]/)?.[1],
    uri: body.match(/\[uri "([^"]*)"\]/)?.[1],
    denied: /Access denied/i.test(body),
    rules: [{
      ruleId: body.match(/\[id "(\d+)"\]/)?.[1],
      msg,
      severity: body.match(/\[severity "([^"]*)"\]/)?.[1],
      isScore: /Anomaly Score/i.test(msg ?? ''),
    }],
    raw: body,
  };
}

export function parseWafEvents(rawLogs: string): WafEvent[] {
  if (!rawLogs) return [];
  const events: WafEvent[] = [];
  for (const line of rawLogs.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Docker `timestamps:true` may prefix JSON lines too — keep it as the
    // unambiguous instant, then locate the brace.
    const dockerIso = trimmed.match(DOCKER_ISO)?.[1];
    const braceIdx = trimmed.indexOf('{');
    const event = braceIdx >= 0 && trimmed.slice(braceIdx).startsWith('{"transaction"')
      ? parseJsonLine(trimmed.slice(braceIdx), dockerIso)
      : parseTextLine(trimmed);
    if (event) events.push(event);
  }
  return events;
}

/** Rule-hit counters (scoring rules excluded) — the calibration view. */
export function countByRule(events: WafEvent[]): Array<{ ruleId: string; msg?: string; count: number }> {
  const map = new Map<string, { ruleId: string; msg?: string; count: number }>();
  for (const ev of events) {
    for (const r of ev.rules) {
      if (r.isScore || !r.ruleId) continue;
      const entry = map.get(r.ruleId) ?? { ruleId: r.ruleId, msg: r.msg, count: 0 };
      entry.count += 1;
      map.set(r.ruleId, entry);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** Severity counters across rule hits (scoring rules excluded). */
export function countBySeverity(events: WafEvent[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const ev of events) {
    for (const r of ev.rules) {
      if (r.isScore || !r.severity) continue;
      counts[r.severity] = (counts[r.severity] ?? 0) + 1;
    }
  }
  return counts;
}
