// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-ter — a WAF CONFIG change is applied in place (no recreation, no dropped connection), fail-closed:
 *  - the candidate is pre-tested (`nginx -t`) in a THROWAWAY twin of the running WAF (its image, env, network,
 *    posture), on the candidate directory — a refused candidate never reaches the served file, no SIGHUP;
 *  - the served file is swapped atomically (temp + rename, in the rules DIRECTORY on the CRS plugins hook);
 *  - SIGHUP through the Docker API, proven by new worker processes — none → the previous file is restored;
 *  - the WAF container itself is never stopped, removed nor created by a reload.
 * Real files (a temp dir as the shared volume); dockerode faked.
 */
import { describe, it, expect, jest, beforeEach, afterAll } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'waf-reload-'));
const LIVE = path.join(BASE, 'waf', 'traefik-beta', 'plugins', 'traefik-manager-before.conf');
const calls: string[] = [];
const state = { validatorExit: 0, workersAfterHup: ['201', '202'], running: true, mounts: [{ Destination: '/opt/owasp-crs/plugins' }] as Array<{ Destination: string }>, inspect404: false };
let workers = ['101', '102'];
const validatorCfg: Array<Record<string, any>> = [];
const waf = {
  inspect: async () => {
    if (state.inspect404) throw Object.assign(new Error('no such container'), { statusCode: 404 });
    return { Name: '/waf-beta', Image: 'sha256:running', State: { Running: state.running }, Mounts: state.mounts, Config: { User: '101:101', Env: ['BACKEND=http://traefik-beta:80', 'PORT=8080'] }, HostConfig: { NetworkMode: 'cd-ctrl-traefik-beta' } };
  },
  top: async () => ({ Titles: ['UID', 'PID', 'PPID', 'CMD'], Processes: [['101', '1', '0', 'nginx: master process nginx -g daemon off;'], ...workers.map((p) => ['101', p, '1', 'nginx: worker process'])] }),
  kill: async (o: { signal: string }) => { calls.push(`kill:${o.signal}:${fs.readFileSync(LIVE, 'utf8').includes('blockmark') ? 'new' : 'old'}`); workers = state.workersAfterHup; },
  stop: async () => { calls.push('waf:stop'); }, remove: async () => { calls.push('waf:remove'); },
};
const fakeDocker = {
  getContainer: (name: string) => (name === 'waf-beta' ? waf : { remove: async () => { calls.push(`rm:${name}`); } }),
  createContainer: async (cfg: Record<string, any>) => {
    validatorCfg.push(cfg); calls.push(`create:${cfg.name}`);
    return {
      start: async () => { calls.push('validator:start'); },
      wait: async () => ({ StatusCode: state.validatorExit }),
      logs: async () => Buffer.from('nginx: [emerg] "modsecurity_rules_file" directive Rules error. Invalid regular expression: (\nnginx: configuration file /etc/nginx/nginx.conf test failed\n'),
      remove: async () => { calls.push('validator:remove'); },
    };
  },
};
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ CONFIG_BASE_PATH: BASE, HOST_CONFIG_PATH: '/host' }));
const dispatcher = { id: 'disp', name: 'beta', containerName: 'traefik-beta', wafContainerName: 'waf-beta', wafLevel: 'LOW', wafMode: 'BLOCK', domains: [{ name: 'shop.example.test', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'LOW', wafExclusions: [] }] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { traefikInstance: { findUnique: async () => dispatcher } } }));

const { reloadWafRules, hotReloadState, WafReloadError, reloadTiming } = await import('../src/services/waf/wafReload.js');

const OLD = '# previous rules\nSecAction "id:999999,phase:1,pass,nolog"\n';
beforeEach(() => {
  calls.length = 0; validatorCfg.length = 0; workers = ['101', '102'];
  Object.assign(state, { validatorExit: 0, workersAfterHup: ['201', '202'], running: true, mounts: [{ Destination: '/opt/owasp-crs/plugins' }], inspect404: false });
  dispatcher.domains[0].wafMode = 'BLOCK';
  fs.mkdirSync(path.dirname(LIVE), { recursive: true }); fs.writeFileSync(LIVE, OLD);
});
afterAll(() => fs.rmSync(BASE, { recursive: true, force: true }));
const mark = () => { (dispatcher.domains[0] as Record<string, unknown>).name = 'blockmark.example.test'; };

describe('hot reload', () => {
  it('pre-test in a throwaway twin, atomic swap, SIGHUP on the NEW file, proven by new workers — the WAF container never recreated', async () => {
    mark();
    await reloadWafRules('disp');
    expect(validatorCfg[0]).toMatchObject({
      name: 'waf-beta-validate', Image: 'sha256:running', User: '101:101', Env: ['BACKEND=http://traefik-beta:80', 'PORT=8080'], Cmd: ['nginx', '-t'],
      HostConfig: { NetworkMode: 'cd-ctrl-traefik-beta', Binds: ['/host/waf/traefik-beta/candidate:/opt/owasp-crs/plugins:ro'], CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'] },
    });
    expect(calls).toEqual(['rm:waf-beta-validate', 'create:waf-beta-validate', 'validator:start', 'validator:remove', 'kill:HUP:new']);
    expect(fs.readFileSync(LIVE, 'utf8')).toContain('blockmark\\.example\\.test');
    expect(fs.readdirSync(path.dirname(LIVE))).toEqual(['traefik-manager-before.conf']); // no temp file left behind
    expect(fs.existsSync(path.join(BASE, 'waf', 'traefik-beta', 'candidate'))).toBe(false);
  });

  it('a candidate refused by nginx -t → WAF_CONFIG_INVALID with nginx\'s reason; the served file untouched, no SIGHUP', async () => {
    mark(); state.validatorExit = 1;
    const err = await reloadWafRules('disp').catch((e) => e);
    expect(err).toBeInstanceOf(WafReloadError);
    expect(err).toMatchObject({ code: 'WAF_CONFIG_INVALID', message: expect.stringContaining('[emerg]') });
    expect(fs.readFileSync(LIVE, 'utf8')).toBe(OLD);
    expect(calls.some((c) => c.startsWith('kill'))).toBe(false);
    expect(calls).toContain('validator:remove');
  });

  it('an injectable stored value → WAF_CONFIG_INVALID before anything runs', async () => {
    (dispatcher.domains[0] as Record<string, unknown>).name = 'evil.test" "id:1,ctl:ruleEngine=Off';
    await expect(reloadWafRules('disp')).rejects.toMatchObject({ code: 'WAF_CONFIG_INVALID' });
    expect([calls, fs.readFileSync(LIVE, 'utf8')]).toEqual([[], OLD]);
    (dispatcher.domains[0] as Record<string, unknown>).name = 'shop.example.test';
  });

  it('SIGHUP without new workers (nginx kept the old ones) → the previous file restored, WAF_RELOAD_FAILED', async () => {
    Object.assign(reloadTiming, { proofMs: 60, pollMs: 10 });
    try {
      mark(); state.workersAfterHup = ['101', '102'];
      expect(await reloadWafRules('disp').catch((e) => e)).toMatchObject({ code: 'WAF_RELOAD_FAILED' });
      expect(calls).toContain('kill:HUP:new'); // the new file WAS offered to nginx...
      expect(fs.readFileSync(LIVE, 'utf8')).toBe(OLD); // ...refused: the disk again equals what serves
      expect(calls.filter((c) => c.startsWith('waf:'))).toEqual([]);
    } finally { Object.assign(reloadTiming, { proofMs: 5_000, pollMs: 200 }); }
  });

  it('hotReloadState: running + rules directory → ready; the legacy file bind → legacy-layout; stopped or gone → not-running', async () => {
    expect(await hotReloadState('waf-beta')).toBe('ready');
    state.mounts = [{ Destination: '/etc/modsecurity.d/owasp-crs/rules/REQUEST-900-EXCLUSION-RULES-BEFORE-CRS.conf' }];
    expect(await hotReloadState('waf-beta')).toBe('legacy-layout');
    state.running = false;
    expect(await hotReloadState('waf-beta')).toBe('not-running');
    state.inspect404 = true;
    expect(await hotReloadState('waf-beta')).toBe('not-running');
  });
});
