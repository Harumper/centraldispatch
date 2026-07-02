import { describe, it, expect } from 'vitest';
import { parseWafEvents } from './wafLogParser';

// Realistic nginx+ModSecurity v3 error-log line, docker `timestamps: true` prefix.
const DENY_LINE = '2026-07-02T14:03:21.123456789Z 2026/07/02 14:03:21 [error] 8#8: *42 [client 203.0.113.7] ModSecurity: Access denied with code 403 (phase 2). Matched "Operator `Ge\' with parameter `5\' against variable `TX:ANOMALY_SCORE\'" [file "/etc/modsecurity.d/owasp-crs/rules/REQUEST-949-BLOCKING-EVALUATION.conf"] [line "80"] [id "949110"] [msg "Inbound Anomaly Score Exceeded (Total Score: 10)"] [severity "CRITICAL"] [uri "/produits"] [unique_id "1719928200"]';
const WARN_LINE = '2026-07-02T14:03:21.100000000Z 2026/07/02 14:03:21 [error] 8#8: *42 [client 203.0.113.7] ModSecurity: Warning. detected SQLi using libinjection [file "..."] [id "942100"] [msg "SQL Injection Attack Detected via libinjection"] [severity "CRITICAL"] [uri "/produits"]';
const NOISE_LINE = '2026-07-02T14:03:20.000000000Z 203.0.113.7 - - [02/Jul/2026:14:03:20 +0000] "GET / HTTP/1.1" 200 612';
const WEIRD_MODSEC_LINE = '2026-07-02T14:04:00.000000000Z something ModSecurity happened but in an unexpected format';

describe('parseWafEvents', () => {
  it('extrait ts/ip/id/msg/severity/uri d\'une ligne Access denied', () => {
    const [ev] = parseWafEvents(DENY_LINE);
    expect(ev.denied).toBe(true);
    expect(ev.timestamp).toBe('2026-07-02 14:03:21');
    expect(ev.clientIp).toBe('203.0.113.7');
    expect(ev.ruleIds).toEqual(['949110']);
    expect(ev.msg).toContain('Inbound Anomaly Score Exceeded');
    expect(ev.severity).toBe('CRITICAL');
    expect(ev.uri).toBe('/produits');
  });

  it('distingue Warning (DETECT) de Access denied (BLOCK)', () => {
    const [ev] = parseWafEvents(WARN_LINE);
    expect(ev.denied).toBe(false);
    expect(ev.ruleIds).toEqual(['942100']);
  });

  it('ignore les lignes access-log sans ModSecurity', () => {
    expect(parseWafEvents(NOISE_LINE)).toHaveLength(0);
  });

  it('ne perd jamais une ligne ModSecurity non parsable (raw conservé)', () => {
    const [ev] = parseWafEvents(WEIRD_MODSEC_LINE);
    expect(ev.ruleIds).toEqual([]);
    expect(ev.msg).toBeUndefined();
    expect(ev.raw).toContain('unexpected format');
  });

  it('multi-lignes: un événement par ligne ModSecurity, ordre conservé', () => {
    const events = parseWafEvents([NOISE_LINE, WARN_LINE, DENY_LINE].join('\n'));
    expect(events).toHaveLength(2);
    expect(events[0].denied).toBe(false);
    expect(events[1].denied).toBe(true);
  });

  it('payload d\'attaque reste une string inerte (jamais évaluée)', () => {
    const xss = DENY_LINE.replace('/produits', '/<script>alert(1)</script>');
    const [ev] = parseWafEvents(xss);
    expect(ev.uri).toBe('/<script>alert(1)</script>'); // texte brut, échappé au rendu par React
  });
});
