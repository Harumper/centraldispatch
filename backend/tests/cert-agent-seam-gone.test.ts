// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D1 — the certificate agent's seam is gone from the socle: certIssuance and certFollower no longer call a
 * `certificateStored` hook, and the core registry no longer offers `certAgentHooks` / `registerCertAgentHooks`. No file
 * of src/ (core or ee) names them any more, and the agent module itself is gone.
 */
import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.resolve('src');
const tsFiles = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : [])) : []);

describe('the cert agent seam is gone (lot D1)', () => {
  it('the core registry exports no agent hook accessor', async () => {
    const registry = await import('../src/eeRegistry.js') as Record<string, unknown>;
    expect(registry.certAgentHooks).toBeUndefined();
    expect(registry.registerCertAgentHooks).toBeUndefined();
  });
  it('no source file names the hook any more; the agent module is gone', () => {
    expect(fs.existsSync(path.join(SRC, 'ee', 'agent'))).toBe(false);
    expect(tsFiles(SRC).filter((f) => /certAgentHooks|CertAgentHooks|certificateStored/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
