// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C5 — every real-database suite (one that reads CERTS_DB_URL or DELEGATION_DB_URL) is declared
 * with describeRealDb: it then never runs at the same time as another one on the same database (the
 * shared-database lock, tests/helpers/realDb.ts). A suite that forgets it would reopen the class of the
 * certs-master-db flake (one suite's rows read by another's global query) — refused here, at once.
 */
import { describe, it, expect } from '@jest/globals';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const suites = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? suites(p) : f.endsWith('.test.ts') ? [p] : [];
});

describe('lot C5 — real-database suites are isolated from each other', () => {
  const realDb = suites(root).filter((f) => /process\.env\.(CERTS_DB_URL|DELEGATION_DB_URL)/.test(readFileSync(f, 'utf8')));
  it('there are real-database suites to check (3 in the core edition, more with ee/)', () => { expect(realDb.length).toBeGreaterThan(0); });
  it('each one is declared with describeRealDb — never a bare describe / describe.skip on its URL, never its own lock', () => {
    const offenders = realDb.filter((f) => {
      const src = readFileSync(f, 'utf8');
      return !/describeRealDb\(/.test(src) || /\? describe : describe\.skip/.test(src) || /lockSharedDb\(|lockSettings\(/.test(src);
    }).map((f) => path.relative(root, f));
    expect(offenders).toEqual([]);
  });
  it('a CORE suite (outside tests/ee) reads CERTS_DB_URL only — the core CI job sets no DELEGATION_DB_URL (ci/require-real-db.sh)', () => {
    const offenders = realDb.filter((f) => !path.relative(root, f).startsWith(`ee${path.sep}`) && /process\.env\.DELEGATION_DB_URL/.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(root, f));
    expect(offenders).toEqual([]);
  });
});
