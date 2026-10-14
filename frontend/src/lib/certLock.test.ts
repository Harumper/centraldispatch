// SPDX-License-Identifier: AGPL-3.0-or-later
/** T4 — the domain lock's tone, from the state the app already has (no new data). */
import { describe, it, expect } from 'vitest';
import { certLockTone } from './certLock';

describe('certLockTone', () => {
  it('no TLS → open lock; OK → ok; expiring / staging → warn; no certificate served → bad; unchecked / check failed → unknown', () => {
    expect([certLockTone('NONE', 'OK'), certLockTone('LETSENCRYPT', 'OK'), certLockTone('LETSENCRYPT', 'EXPIRING'), certLockTone('LETSENCRYPT', 'STAGING'),
      certLockTone('LETSENCRYPT', 'DEFAULT_CERT'), certLockTone('LETSENCRYPT', null), certLockTone('LETSENCRYPT', 'ERROR')]).toEqual(['none', 'ok', 'warn', 'warn', 'bad', 'unknown', 'unknown']);
  });
  it('a renewal failing (certificate layer on) wins over a still-valid check', () => {
    expect(certLockTone('LETSENCRYPT', 'OK', true)).toBe('bad');
  });
});
