// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Retrait de l'agent (lots 3-4) — the socle's two call sites (certIssuance, certFollower) reach the agent only through
 * certAgentHooks(): the accessor stays defined in the core and returns null, whatever this edition loads — no module of
 * src/ee exports a `certAgent` hook any more, and the agent module itself is gone.
 */
import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

const EE = path.resolve('src/ee');
const tsFiles = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : [])) : []);

describe('the cert agent hook is inert', () => {
  it('the core accessor is defined and returns null, before and after loading the Pro modules this edition carries', async () => {
    const registry = await import('../src/eeRegistry.js');
    expect(typeof registry.certAgentHooks).toBe('function');
    expect(registry.certAgentHooks()).toBeNull();
    await registry.loadEeModule('masterHa'); // the one index.ts always loads (null in the core edition)
    expect(registry.certAgentHooks()).toBeNull();
  });
  it('no Pro module exports a certAgent hook; the agent module is gone', () => {
    expect(fs.existsSync(path.join(EE, 'agent'))).toBe(false);
    expect(tsFiles(EE).filter((f) => /export\s+const\s+certAgent\b/.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
});
