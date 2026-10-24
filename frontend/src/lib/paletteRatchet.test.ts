// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Tints batch — a RATCHET on the raw palette (a palette class is the same in every theme: the light one breaks): every
 * colour is a token (status: text-/bg-/border-<status>…, category: cat-*, neutral: content-/surface-/border…). Named
 * exceptions: the React Flow canvas (components/nodes|edges, pages/canvas, components/topology — its own chantier, cat-* /
 * px geometry) and the terminal's ANSI colours (utils/ansiToHtml.ts). What is LEFT TO DECIDE (ambiguous: info boxes in
 * blue, opacity-modified text, focus rings, solid role badges, the service form's violet theme…) is listed below, EXACTLY:
 * a new raw class fails, and a fixed one must leave the list — the list only shrinks.
 */
import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const EXCEPTIONS = /^\/src\/(components\/(nodes|edges|topology)\/|pages\/canvas\/|utils\/ansiToHtml\.ts$)/;
const PALETTE = /(?<![\w-])((?:[a-z-]+:)*(?:text|bg|border|ring|from|to|via|divide|fill|stroke|outline|shadow|placeholder|decoration|accent|caret)(?:-[lrtbxy])?-(?:red|green|yellow|amber|orange|emerald|lime|blue|cyan|sky|teal|indigo|violet|purple|fuchsia|pink|rose|gray|slate|zinc|neutral|stone)-\d{2,3}(?:\/\d+)?)/g;

/** Left to decide (tints finishing, 24/10): the service form's violet theme + focus rings, opacity-modified texts, the log search highlight. */
const LEFT_TO_DECIDE: Record<string, string[]> = {
  '/src/components/HostPortWarning.tsx': ['text-amber-200/80'],
  '/src/components/Stepper.tsx': ['bg-green-500/40'],
  '/src/components/logsModal/LogViewer.tsx': ['bg-yellow-500/40', 'text-yellow-200'],
  '/src/components/serviceWizard/StepOptions.tsx': ['focus:ring-green-500'],
  '/src/components/serviceWizard/StepServiceInfo.tsx': ['bg-purple-500/10', 'border-purple-500/30', 'focus:border-purple-500', 'focus:border-purple-500', 'focus:border-purple-500', 'focus:ring-amber-500', 'focus:ring-purple-500', 'focus:ring-purple-500', 'focus:ring-purple-500', 'hover:text-purple-300', 'text-purple-400', 'text-purple-400', 'text-purple-500', 'text-purple-500', 'text-purple-500'],
  '/src/components/waf/WafRoutingErrorBanner.tsx': ['text-red-300/80'],
  '/src/pages/containers/InstanceAdvancedConfig.tsx': ['text-amber-200/70', 'text-amber-200/90'],
  '/src/pages/containers/LogsSection.tsx': ['bg-gray-950'],
  '/src/pages/containers/UpdatesTab.tsx': ['text-amber-400/70'],
  '/src/pages/documentation/TraefikSection.tsx': ['border-orange-500/50'],
  '/src/pages/domains/wizard/StepChallenge.tsx': ['text-amber-100'],
  '/src/pages/login/EmergencyLoginForm.tsx': ['focus:ring-amber-500/50'],
  '/src/pages/services/GeneralSection.tsx': ['focus:ring-amber-500'],
  '/src/pages/waf/WafEventsLog.tsx': ['text-green-500/60'],
};

describe('raw palette ratchet', () => {
  it('the scan sees the sources', () => { expect(Object.keys(SOURCES).length).toBeGreaterThan(300); });
  it('outside the named exceptions, the raw palette left is EXACTLY the list to decide (a new one fails, a fixed one must leave it)', () => {
    const found: Record<string, string[]> = {};
    for (const [f, s] of Object.entries(SOURCES)) {
      if (EXCEPTIONS.test(f)) continue;
      const hits = [...s.matchAll(PALETTE)].map((m) => m[1]).sort();
      if (hits.length) found[f] = hits;
    }
    // the core build has no src/ee: an entry is expected only for a file that is there
    expect(found).toEqual(Object.fromEntries(Object.entries(LEFT_TO_DECIDE).filter(([f]) => f in SOURCES)));
  });
});

describe('tints finishing — the decided buckets stay closed', () => {
  const scan = (re: RegExp) => Object.entries(SOURCES).filter(([f]) => !EXCEPTIONS.test(f)).flatMap(([f, s]) => (s.match(re) ?? []).map((m) => `${f}: ${m}`));
  it('no raw SOLID fill (600-900, any hue): solid is a button token (btn-danger / -warning / -success / -accent, bg-*-solid)', () => {
    expect(scan(/(?<![\w-])(?:[a-z-]+:)*bg-(?:red|green|yellow|amber|orange|emerald|lime|blue|cyan|sky|teal|indigo|violet|purple|fuchsia|pink|rose|gray|slate|zinc|stone)-[6-9]00(?:\/\d+)?\b/g)).toEqual([]);
  });
  it('info and identity are not one token any more: no text-info on a mono name / IP / address, nor on the domain icon (→ text-accent)', () => {
    expect(scan(/text-info font-mono|GlobeAltIcon className="[^"]*\btext-info\b/g)).toEqual([]);
  });
});
