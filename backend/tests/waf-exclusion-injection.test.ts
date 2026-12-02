// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * SÉCU — WAF exclusions are interpolated into generated ModSecurity SecRule
 * directives. Before this fix, path / ruleIds / description were free strings:
 * a quote, comma or newline let an OPERATOR inject arbitrary directives
 * (e.g. `SecRuleEngine Off`). Defense in depth:
 *  1. the Zod schema rejects anything outside the real formats;
 *  2. the generator refuses to write a config for an injectable value already
 *     stored (throws, nothing written) and neutralises control characters in
 *     the comment line;
 *  3. a legitimate exclusion generates exactly the expected lines — brique 4: chained to its domain's Host, then the path.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const written: Array<{ path: string; content: string }> = [];
jest.unstable_mockModule('fs/promises', () => ({
  default: {
    mkdir: async () => undefined,
    writeFile: async (p: string, content: string) => { written.push({ path: p, content }); },
    rename: async () => undefined, // brique 4-ter: written to a temp file, then renamed into place
  },
}));
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => ({})) }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ CONFIG_BASE_PATH: '/app/traefik-instances', HOST_CONFIG_PATH: '/data' }));

const { UpdateWafExclusionsSchema } = await import('../src/schemas/traefikEntryPoint.js');
const { generateExclusionsConfig } = await import('../src/services/waf/wafConfigGenerator.js');

const dispatcher = (exclusions: unknown[]) => ({
  id: 'd1', name: 'beta', containerName: 'traefik-beta', wafLevel: 'MEDIUM', wafMode: 'BLOCK',
  domains: [{ name: 'app.example.test', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'MEDIUM', wafExclusions: exclusions }], // brique 4: per domain
});
const HOST = 'SecRule REQUEST_HEADERS:Host "@rx ^(?:[a-z0-9-]+\\.)*app\\.example\\.test(?::\\d+)?$"';
const parse = (exclusions: unknown[]) => UpdateWafExclusionsSchema.safeParse({ exclusions });
const LEGIT = { path: '/api/upload', ruleIds: ['942100', 920420], description: 'Upload endpoint (JSON body)', target: 'ARGS:payload' };

beforeEach(() => { written.length = 0; });

describe('schema — injection rejected at the entry point', () => {
  it('accepts a legitimate exclusion and normalises numeric ids to strings', () => {
    const res = parse([LEGIT]);
    expect(res.success).toBe(true);
    expect(res.success && res.data.exclusions[0].ruleIds).toEqual(['942100', '920420']);
  });

  it.each([
    ['quote in path', { ...LEGIT, path: '/x" "id:1,phase:1,pass,ctl:ruleEngine=Off" "' }],
    ['newline in path', { ...LEGIT, path: '/x\nSecRuleEngine Off' }],
    ['space + directive in path', { ...LEGIT, path: '/x SecRuleEngine Off' }],
    ['path traversal', { ...LEGIT, path: '/x/../y' }],
    ['path without leading slash', { ...LEGIT, path: 'api' }],
    ['non-numeric ruleId', { ...LEGIT, ruleIds: ['942100,ctl:ruleEngine=Off'] }],
    ['directive in ruleId', { ...LEGIT, ruleIds: ['1"\nSecRuleEngine Off'] }],
    ['ruleId too long', { ...LEGIT, ruleIds: ['9421000000'] }],
    ['negative numeric ruleId', { ...LEGIT, ruleIds: [-1] }],
    ['newline in description', { ...LEGIT, description: 'ok\nSecRuleEngine Off' }],
    ['carriage return in description', { ...LEGIT, description: 'ok\r\nSecRuleEngine Off' }],
    ['quote/whitespace in target', { ...LEGIT, target: 'ARGS:x" "SecRuleEngine Off' }],
  ])('rejects %s', (_label, exclusion) => {
    expect(parse([exclusion]).success).toBe(false);
  });
});

describe('generator — last barrier', () => {
  it('emits exactly the expected directives for a legitimate exclusion (with and without target)', async () => {
    await generateExclusionsConfig(dispatcher([LEGIT, { path: '/legacy', ruleIds: [930120], description: 'Whole rule off on /legacy' }]));
    const content = written[0].content;
    expect(content).toContain('#   Upload endpoint (JSON body) (target ARGS:payload)');
    expect(content).toContain(`${HOST} "id:1000000,phase:1,pass,nolog,t:none,t:lowercase,chain"\n  SecRule REQUEST_URI "@beginsWith /api/upload" "t:none,ctl:ruleRemoveTargetById=942100;ARGS:payload"`);
    expect(content).toContain(`${HOST} "id:1000001,phase:1,pass,nolog,t:none,t:lowercase,chain"\n  SecRule REQUEST_URI "@beginsWith /api/upload" "t:none,ctl:ruleRemoveTargetById=920420;ARGS:payload"`);
    expect(content).toContain('#   Whole rule off on /legacy');
    expect(content).toContain(`${HOST} "id:1000002,phase:1,pass,nolog,t:none,t:lowercase,chain"\n  SecRule REQUEST_URI "@beginsWith /legacy" "t:none,ctl:ruleRemoveById=930120"`);
    expect(content).toContain('SecAction "id:999999,phase:1,pass,nolog"');
  });

  it.each([
    ['path', { ...LEGIT, path: '/x" "id:1,phase:1,pass,ctl:ruleEngine=Off" "' }],
    ['ruleId', { ...LEGIT, ruleIds: ['942100"\nSecRuleEngine Off'] }],
    ['target', { ...LEGIT, target: 'ARGS:x" "SecRuleEngine Off' }],
  ])('refuses to write anything when a stored %s is injectable', async (_field, exclusion) => {
    await expect(generateExclusionsConfig(dispatcher([exclusion]))).rejects.toThrow(/could inject a ModSecurity directive/);
    expect(written).toHaveLength(0);
  });

  it('neutralises control characters in a stored description so the comment cannot become a directive', async () => {
    await generateExclusionsConfig(dispatcher([{ ...LEGIT, target: undefined, description: 'ok\nSecRuleEngine Off\r\n' }]));
    const content = written[0].content;
    expect(content).toContain('#   ok SecRuleEngine Off');
    expect(content).not.toMatch(/^\s*SecRuleEngine Off/m);
    expect(content.split('\n').map(l => l.trim()).filter(l => l.startsWith('Sec')).every(l => l.startsWith('SecRule REQUEST_HEADERS:Host') || l.startsWith('SecRule REQUEST_URI') || l.startsWith('SecAction'))).toBe(true);
  });
});
