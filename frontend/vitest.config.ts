// SPDX-License-Identifier: AGPL-3.0-or-later
/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Parallelism and timeouts (T1) — chosen from measurements, not guesses.
 *
 * Vitest defaults to `availableParallelism - 1` forked workers (15 on a 16-core
 * host). Each worker boots jsdom + React + the whole i18n bundle for its file
 * (first test of a file: ~330 ms alone, ~14 ms for the following ones). On a
 * shared/loaded machine 15 workers fight for CPU and every file slows down 5-8×:
 * the first test of many files and the two wizard suites then blow the 5 s
 * default and the run turns red although nothing is wrong. Sequential runs pass.
 *  - maxWorkers 4 locally: the suite still takes ~half the sequential time
 *    without saturating a shared box; 2 in CI (shared runners have ~2 vCPU).
 *  - testTimeout 15 s: the slowest test (wizard walk-through, 20-36 user
 *    interactions) needs ~2.7 s under load — a 5× margin, not a bandage on a
 *    stuck waitFor (none exists: every test finishes well under 3 s alone).
 */
const isCI = !!process.env.CI;

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    maxWorkers: isCI ? 2 : 4,
    testTimeout: 15_000,
  },
});
