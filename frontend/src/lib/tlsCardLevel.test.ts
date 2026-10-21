// SPDX-License-Identifier: AGPL-3.0-or-later
/** TLS « By domain » cards: the stripe READ from the facts useTlsHouse computed (never recomputed). */
import { describe, it, expect } from 'vitest';
import { tlsCardLevel } from './tlsCardLevel';

const v = (over: Record<string, unknown> = {}) => ({ cert: { tone: 'ok' }, termination: { handover: false }, backend: { head: 'verified' }, ...over }) as never;

describe('tlsCardLevel', () => {
  it('red: certificate bad, or a clear hop EXPOSED; an internal clear hop never raises it', () => {
    expect(tlsCardLevel(v({ cert: { tone: 'bad' } }))).toBe('red');
    expect(tlsCardLevel(v({ backend: { head: 'clear', clear: 'exposed' } }))).toBe('red');
    expect(tlsCardLevel(v({ backend: { head: 'clear', clear: 'internal' } }))).toBe('green');
  });
  it('yellow: certificate warns, handover in progress, a backend hop unverified / unverifiable; gray: no certificate followed', () => {
    expect(tlsCardLevel(v({ cert: { tone: 'warn' } }))).toBe('yellow');
    expect(tlsCardLevel(v({ termination: { handover: true } }))).toBe('yellow');
    expect(tlsCardLevel(v({ backend: { head: 'unverifiable' } }))).toBe('yellow');
    expect(tlsCardLevel(v({ cert: { tone: 'none' }, backend: { head: null } }))).toBe('gray');
    expect(tlsCardLevel(v())).toBe('green');
  });
});
