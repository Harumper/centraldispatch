#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Reproducible license tally for THIRD_PARTY.md, read from the committed package-lock.json
 * files (no install needed, same result on any machine for a given commit).
 *
 *   node scripts/license-tally.mjs            # markdown tables for backend and frontend
 *
 * Counts unique name@version entries of each lockfile — production, development and optional
 * platform binaries alike. Lists entries whose lockfile record carries no license, and flags
 * every license outside the permissive set so it gets reviewed before a dependency lands.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PERMISSIVE = /^(MIT|ISC|Apache-2\.0|BSD-[23]-Clause|0BSD|BlueOak-1\.0\.0|Unlicense|MIT-0|CC0-1\.0|Python-2\.0|CC-BY-4\.0)$/;

/** Every license in the SPDX expression is permissive ("MIT OR CC0-1.0", "MIT and ISC"…). A choice like "BSD-3-Clause OR GPL-2.0" stays flagged so the choice is documented. */
function isPermissive(expr) {
  return expr.replace(/[()]/g, ' ').split(/\s+(?:OR|AND)\s+/i).map((t) => t.trim()).filter(Boolean).every((t) => PERMISSIVE.test(t));
}

function tally(app) {
  const lock = JSON.parse(readFileSync(join(root, app, 'package-lock.json'), 'utf8'));
  const seen = new Map();
  for (const [path, meta] of Object.entries(lock.packages ?? {})) {
    if (!path) continue; // the project itself
    const name = meta.name ?? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const key = `${name}@${meta.version}`;
    if (!seen.has(key)) seen.set(key, { name, license: typeof meta.license === 'string' ? meta.license : (meta.license?.type ?? null) });
  }
  const counts = new Map();
  const missing = [];
  const review = new Set();
  for (const { name, license } of seen.values()) {
    const l = license ?? '(not recorded in the lockfile)';
    counts.set(l, (counts.get(l) ?? 0) + 1);
    if (!license) missing.push(name);
    else if (!isPermissive(license)) review.add(`${license}: ${name}`);
  }
  return { total: seen.size, counts: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), missing: missing.sort(), review: [...review].sort() };
}

for (const app of ['backend', 'frontend']) {
  const t = tally(app);
  console.log(`## npm dependencies — ${app} (${t.total} packages)\n\n| License | Packages |\n|---|---|`);
  for (const [l, n] of t.counts) console.log(`| ${l} | ${n} |`);
  if (t.missing.length) console.log(`\nNo license recorded in the lockfile: ${t.missing.join(', ')}`);
  if (t.review.length) console.log(`\nTo review (not in the permissive set):\n${t.review.map((r) => `- ${r}`).join('\n')}`);
  console.log('');
}
