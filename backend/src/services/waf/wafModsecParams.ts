// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF level/mode → ModSecurity parameters, and the directive-injection sanitisation.
 * Extracted from wafConfigGenerator (Q1): pure mapping + validation, no I/O.
 */

export interface AnomalyThresholds {
  inbound: number;
  outbound: number;
}

/**
 * Convert WAF level to paranoia level
 */
export function getParanoiaLevel(wafLevel: string): number {
  const levels: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, PARANOID: 4 };
  return levels[wafLevel] || 2;
}

/**
 * Convert WAF level to anomaly thresholds
 */
export function getAnomalyThresholds(wafLevel: string): AnomalyThresholds {
  const thresholds: Record<string, AnomalyThresholds> = {
    LOW: { inbound: 10, outbound: 8 },
    MEDIUM: { inbound: 5, outbound: 4 },
    HIGH: { inbound: 3, outbound: 2 },
    PARANOID: { inbound: 1, outbound: 1 }
  };
  return thresholds[wafLevel] || thresholds.MEDIUM;
}

/**
 * Convert WAF mode to ModSecurity rule engine setting
 */
export function getModSecRuleEngine(wafMode: string): string {
  return wafMode === 'BLOCK' ? 'On' : 'DetectionOnly';
}

// ---------------------------------------------------------------------------
// Last barrier against ModSecurity directive injection. The Zod schema
// (schemas/traefikEntryPoint.ts) is the first line of defense; exclusions stored
// before it existed, or reaching this code by any other path, are re-checked
// here. A value that could break out of the generated directive makes the whole
// generation FAIL (no config written) rather than produce an injectable file.
// ---------------------------------------------------------------------------
export const MODSEC_PATH_RE = /^\/[A-Za-z0-9/_.~%-]*$/;
export const MODSEC_RULE_ID_RE = /^\d{1,9}$/;
export const MODSEC_TARGET_RE = /^[A-Z_]+(:[A-Za-z0-9_.-]+)?$/;

export function assertModsecSafe(value: unknown, re: RegExp, field: string): string {
  const s = String(value);
  if (!re.test(s) || (field === 'path' && s.includes('..'))) {
    throw new Error(`[WafService] refusing to generate exclusions: ${field} "${s.slice(0, 40)}" could inject a ModSecurity directive`);
  }
  return s;
}

/** A `# comment` line can only be escaped by a line break: strip every control character. */
export function safeComment(text: string | undefined, fallback: string): string {
  const cleaned = (text ?? '').replace(/\p{Cc}+/gu, ' ').trim().slice(0, 512);
  return cleaned || fallback;
}
