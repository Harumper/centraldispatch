// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { parseWafEvents, countByRule, countBySeverity, modSecTimestampToIso } from './wafLogParser';

// Fixture derived from a REAL transaction captured on the prod WAF image
// (probe container, DetectionOnly): exact structure, abbreviated messages.
const SQLI_TX = JSON.stringify({
  transaction: {
    client_ip: '172.17.0.1',
    time_stamp: 'Thu Jul  2 18:51:30 2026',
    unique_id: '178301829014.544803',
    is_interrupted: false,
    request: { method: 'GET', uri: "/produits?id=1%27%20OR%20%271%27=%271" },
    response: { http_code: 502 },
    messages: [
      { message: 'SQL Injection Attack Detected via libinjection',
        details: { ruleId: '942100', severity: '2', data: "Matched Data: s&sos found within ARGS:id: 1' OR '1'='1", match: 'detected SQLi using libinjection.' } },
      { message: 'SQL Injection Attack: SQL Boolean-based attack detected',
        details: { ruleId: '942130', severity: '2', data: "Matched Data:  '1'='1 found within ARGS:id: 1", match: '…' } },
      { message: 'Inbound Anomaly Score Exceeded (Total Score: 40)',
        details: { ruleId: '949110', severity: '0', data: '', match: "Matched \"Operator `Ge' with parameter `5' against variable `TX:BLOCKING_INBOUND_ANOMALY_SCORE' (Value: `40' )" } },
    ],
  },
});

const BLOCKED_TX = JSON.stringify({
  transaction: {
    client_ip: '203.0.113.7', time_stamp: 'Thu Jul  2 19:00:00 2026', unique_id: '42',
    is_interrupted: true,
    request: { method: 'GET', uri: '/login' },
    response: { http_code: 403 },
    messages: [{ message: 'SQL Injection Attack', details: { ruleId: '942390', severity: '2', data: 'x', match: 'm' } }],
  },
});

const XSS_TX = JSON.stringify({
  transaction: {
    client_ip: '1.2.3.4', time_stamp: 'now', unique_id: '7', is_interrupted: false,
    request: { method: 'GET', uri: '/search?q=<script>alert(1)</script>' },
    response: { http_code: 200 },
    messages: [{ message: 'XSS Attack Detected', details: { ruleId: '941100', severity: '2', data: 'Matched Data: <script>alert(1)</script> found within ARGS:q', match: 'm' } }],
  },
});

// Legacy nginx error-log format (mixed logs fallback).
const LEGACY_LINE = '2026-07-02T14:03:21.123456789Z 2026/07/02 14:03:21 [error] 8#8: *42 [client 203.0.113.7] ModSecurity: Access denied with code 403 (phase 2). [id "949110"] [msg "Inbound Anomaly Score Exceeded (Total Score: 10)"] [severity "CRITICAL"] [uri "/produits"]';
const NOISE_LINE = '2026/07/02 18:51:30 [error] 597#597: *1 connect() failed (111: Connection refused) while connecting to upstream';
const TRUNCATED_TX = '{"transaction": {"client_ip": "1.2.3.4", "request": {"uri": "/x"';

describe('parseWafEvents (JSON audit log)', () => {
  it('parse une transaction réelle : champs, règles, score/seuil', () => {
    const [ev] = parseWafEvents(SQLI_TX);
    expect(ev.clientIp).toBe('172.17.0.1');
    expect(ev.method).toBe('GET');
    expect(ev.uri).toContain('/produits');
    expect(ev.httpCode).toBe(502);
    expect(ev.uniqueId).toBe('178301829014.544803');
    expect(ev.denied).toBe(false); // DetectionOnly
    expect(ev.anomalyScore).toBe(40);
    expect(ev.anomalyThreshold).toBe(5);
    expect(ev.rules).toHaveLength(3);
    expect(ev.rules[0]).toMatchObject({ ruleId: '942100', severity: 'CRITICAL', isScore: false });
    expect(ev.rules[0].data).toContain('ARGS:id'); // paramètre incriminé → exclusion chirurgicale
    expect(ev.rules[2].isScore).toBe(true); // 949110 = règle de scoring
  });

  it('is_interrupted=true → bloqué', () => {
    const [ev] = parseWafEvents(BLOCKED_TX);
    expect(ev.denied).toBe(true);
    expect(ev.httpCode).toBe(403);
  });

  it('préfixe docker timestamps devant le JSON toléré — et conservé comme instant UTC (B2)', () => {
    const [ev] = parseWafEvents(`2026-07-02T18:51:30.000000000Z ${SQLI_TX}`);
    expect(ev.rules).toHaveLength(3);
    expect(ev.timestampIso).toBe('2026-07-02T18:51:30.000000000Z');
    expect(new Date(ev.timestampIso!).toISOString()).toBe('2026-07-02T18:51:30.000Z');
    expect(ev.timestamp).toBe('Thu Jul  2 18:51:30 2026'); // texte source inchangé
  });

  it('B2 timezone : sans préfixe docker, time_stamp ModSecurity lu en UTC (horloge du conteneur WAF sans TZ)', () => {
    const [ev] = parseWafEvents(SQLI_TX);
    expect(ev.timestampIso).toBe('2026-07-02T18:51:30.000Z');
    expect(modSecTimestampToIso('Sat Sep 26 07:13:27 2026')).toBe('2026-09-26T07:13:27.000Z');
    expect(modSecTimestampToIso('now')).toBeUndefined();
    expect(modSecTimestampToIso(undefined)).toBeUndefined();
    const [xss] = parseWafEvents(XSS_TX);
    expect(xss.timestampIso).toBeUndefined(); // texte brut conservé pour l'affichage de secours
    expect(xss.timestamp).toBe('now');
  });

  it('JSON tronqué → événement brut, jamais droppé ni crash', () => {
    const [ev] = parseWafEvents(TRUNCATED_TX);
    expect(ev.rules).toHaveLength(0);
    expect(ev.raw).toContain('"transaction"');
  });

  it('fallback texte legacy toujours fonctionnel, bruit nginx ignoré', () => {
    const events = parseWafEvents([NOISE_LINE, LEGACY_LINE].join('\n'));
    expect(events).toHaveLength(1);
    expect(events[0].denied).toBe(true);
    expect(events[0].rules[0].ruleId).toBe('949110');
    expect(events[0].timestampIso).toBe('2026-07-02T14:03:21Z'); // préfixe docker → instant UTC
  });

  it('payloads d\'attaque (uri et data) restent des strings inertes', () => {
    const [ev] = parseWafEvents(XSS_TX);
    expect(ev.uri).toBe('/search?q=<script>alert(1)</script>');
    expect(ev.rules[0].data).toContain('<script>alert(1)</script>');
    // Rendu en nœuds texte React (échappés) — jamais dangerouslySetInnerHTML.
  });
});

describe('agrégations (calibration)', () => {
  const events = parseWafEvents([SQLI_TX, SQLI_TX, BLOCKED_TX].join('\n'));

  it('countByRule : trié par fréquence, règles de scoring exclues', () => {
    const rules = countByRule(events);
    expect(rules[0]).toMatchObject({ ruleId: '942100', count: 2 });
    expect(rules.find(r => r.ruleId === '949110')).toBeUndefined();
  });

  it('countBySeverity : totaux par label, scoring exclu', () => {
    expect(countBySeverity(events)).toEqual({ CRITICAL: 5 });
  });
});
