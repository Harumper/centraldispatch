// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Block-by-block enrollment — pasting ANY block, or any single line, into an interactive shell
 * must never close it (the real incident: block 1 pasted into a non-root LOGIN shell, `set -eu` +
 * `exit 1` → SSH session closed). Exercised for real in `sh -i` (busybox ash here; dash and bash on
 * the bench). Same steps as the script: same files, same phase 2, restart.
 */
import { describe, it, expect } from '@jest/globals';
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, writeFileSync, chmodSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { buildThrowawayBlocks } from '../../src/ee/vpn/enrollBlocks.js';
import { buildThrowawayScript } from '../../src/ee/vpn/enrollScript.js';

const m = {
  sessionId: 's1', nodeName: 'nas-1', pendingIp: '10.88.255.254', expiresAt: new Date(Date.now() + 600_000),
  caCert: 'CA-PEM\n', cert: 'THROWAWAY-CERT\n', key: 'THROWAWAY-KEY\n', nonce: 'A'.repeat(43),
  lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242', enrollPort: 4243,
};
const text = buildThrowawayBlocks(m);
const blocks = text.split(/^(?=# ───── \d\. )/m).slice(1);
const root = process.getuid?.() === 0;

/** Feed `input` to an interactive shell (optionally as nobody) and report whether it survived to the end. */
function interactive(input: string, { asNobody = false, env = {} }: { asNobody?: boolean; env?: Record<string, string> } = {}) {
  const feed = `${input}\necho "__STILL_ALIVE__"\n`;
  const r = asNobody
    ? spawnSync('su', ['-s', '/bin/sh', 'nobody', '-c', 'cd /tmp && sh -i'], { input: feed, encoding: 'utf8', timeout: 20_000 })
    : spawnSync('sh', ['-i'], { input: feed, encoding: 'utf8', timeout: 20_000, env: { ...process.env, ...env } });
  return { out: `${r.stdout}${r.stderr}`, alive: r.stdout.includes('__STILL_ALIVE__') };
}

describe('block-by-block rendering: safe to paste', () => {
  it('8 blocks, each syntactically complete; step 0 = a dedicated root shell (sudo -s)', () => {
    expect(blocks).toHaveLength(8);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'bb-'));
    blocks.forEach((b, i) => { const f = path.join(dir, `b${i}.sh`); writeFileSync(f, b); expect(() => execFileSync('sh', ['-n', f])).not.toThrow(); });
    expect(text).toMatch(/^# 0\. FIRST open a dedicated root shell: +sudo -s/m);
  });

  it('contains nothing that can end a shell: no exit, return, break, trap, set -e / set -u', () => {
    const code = text.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
    expect(code).not.toMatch(/\b(exit|return|break|continue|trap)\b/);
    expect(code).not.toMatch(/set -[a-z]*[eu]/);
  });

  (root ? it : it.skip)('THE INCIDENT: block 1 pasted into a NON-root interactive shell → clear ERROR, the shell stays open', () => {
    const r = interactive(blocks[0], { asNobody: true });
    expect(r.out).toMatch(/ERROR: Not root: open a dedicated root shell with "sudo -s"/);
    expect(r.alive).toBe(true);
  });

  (root ? it : it.skip)('worst case: EVERY complete line, pasted alone into a non-root shell, leaves it open', () => {
    // a line opening a heredoc is not complete on its own (it would swallow what follows)
    const lines = [...new Set(text.split('\n').filter((l) => l.trim() && !l.trimStart().startsWith('#') && !/<<'?\w+'?\s*$/.test(l)))];
    const dir = mkdtempSync(path.join(os.tmpdir(), 'bl-'));
    const complete = lines.filter((l, i) => { const f = path.join(dir, `l${i}.sh`); writeFileSync(f, `${l}\n`); return spawnSync('sh', ['-n', f]).status === 0; });
    expect(complete.length).toBeGreaterThan(30);
    const dead = complete.filter((l) => !interactive(l, { asNobody: true }).alive);
    expect(dead).toEqual([]);
  }, 120_000);

  it('a block whose command fails → ERROR, the shell stays open; later blocks refuse to run; cd_enroll_abort cleans up', () => {
    const bin = mkdtempSync(path.join(os.tmpdir(), 'fake-'));
    const fake = (n: string, body: string) => { writeFileSync(path.join(bin, n), `#!/bin/sh\n${body}\n`); chmodSync(path.join(bin, n), 0o755); };
    fake('systemctl', 'exit 0');
    fake('curl', 'exit 22'); // the Nebula download fails
    fake('id', 'echo 0');    // pretend root
    const r = interactive(`${blocks[0]}\n${blocks[1]}\n${blocks[2]}\necho "TMP=$CD_TMP"\ncd_enroll_abort\necho "after abort TMP=[$CD_TMP]"`, { env: { PATH: `${bin}:${process.env.PATH}` } });
    expect(r.out).toContain('Block 1 OK');
    expect(r.out).toContain('ERROR: Could not download Nebula from github.com');
    expect(r.out).not.toContain('Block 2 OK');
    expect(r.out).toMatch(/ERROR: Not ready: run block 1 first .* run cd_enroll_abort/);
    expect(r.out).not.toContain('Block 3 OK');
    const tmp = /TMP=(\/\S+)/.exec(r.out)![1];
    expect(existsSync(tmp)).toBe(false);
    expect(r.out).toContain('after abort TMP=[]');
    expect(r.alive).toBe(true);
  });

  it('a block pasted without block 1 → ERROR « run block 1 first », the shell stays open', () => {
    const r = interactive(blocks[4]);
    expect(r.out).toMatch(/run block 1 first|cd_ready: not found/);
    expect(r.out).not.toContain('Block 5 OK');
    expect(r.alive).toBe(true);
  });

  it('same enrollment as the script: same files, same phase 2, LOCAL keygen, restart onto the real cert', () => {
    const script = buildThrowawayScript(m);
    const files = (s: string) => [...s.matchAll(/base64 -d > \/etc\/nebula\/(\S+)/g)].map((x) => x[1]);
    expect(files(text)).toEqual(files(script));
    for (const needle of ['http://10.88.0.1:4243/phase2', 'nebula-cert" keygen', 'systemctl restart nebula', "'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'", 'releases/download/v1.11.2/']) {
      expect(text).toContain(needle);
      expect(script).toContain(needle);
    }
  });
});
