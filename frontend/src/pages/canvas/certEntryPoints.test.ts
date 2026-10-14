// SPDX-License-Identifier: AGPL-3.0-or-later
/** T4 — the certificate entry points reorganised: « TLS layer » (shows, does not act), one lock per domain, no issuance overlay. */
import { describe, it, expect } from 'vitest';
import fr from '../../i18n/fr/canvas.json';
import en from '../../i18n/en/canvas.json';

const SOURCES = import.meta.glob(['/src/**/*.ts', '/src/**/*.tsx', '!/src/**/*.test.ts', '!/src/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('certificate entry points (T4)', () => {
  it('the toolbar button reads « TLS layer » and says it only shows', () => {
    expect([fr.certLayer.toggle, en.certLayer.toggle]).toEqual(['Couche TLS', 'TLS layer']);
    expect(fr.certLayer.toggleTitle).toMatch(/^Montre, sans rien changer/);
    expect(en.certLayer.toggleTitle).toMatch(/^Shows, changes nothing/);
  });
  it('the issuance-path overlay is gone (code and its lock): the permanent « provides » links say it', () => {
    expect(Object.keys(SOURCES).filter((f) => /issuanceOverlay|issuancePath|TerminationLock/.test(f))).toEqual([]);
    expect(Object.values(SOURCES).filter((s) => /useIssuanceOverlay|cert-issuance-path|TerminationLock/.test(s))).toEqual([]);
  });
  it('one lock per domain node: both domain nodes carry DomainCertLock, the layer marks no longer draw a lock', () => {
    for (const f of ['/src/components/nodes/DomainNode.tsx', '/src/components/nodes/DomainBlockNode.tsx']) expect(SOURCES[f]).toContain('<DomainCertLock domain={data} />');
    expect(SOURCES['/src/components/nodes/CertLayerMarks.tsx']).not.toContain('LockClosedIcon');
  });
});
