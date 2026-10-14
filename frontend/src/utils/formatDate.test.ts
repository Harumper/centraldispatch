// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach } from 'vitest';
import { formatDate, formatDateTime, formatTime, formatAgo } from './formatDate';
import i18n from '../i18n';

describe('formatDate', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  it('returns a dash for null/undefined', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
  });

  it('returns a dash for invalid input', () => {
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('formats an ISO string in en-US by default', () => {
    const result = formatDate('2026-03-15T12:00:00Z');
    // en-US: M/D/YYYY
    expect(result).toMatch(/3\/15\/2026|3\/14\/2026/); // tolerate timezone offset
  });

  it('formats in fr-FR when language is fr', () => {
    i18n.changeLanguage('fr');
    const result = formatDate('2026-03-15T12:00:00Z');
    // fr-FR: DD/MM/YYYY
    expect(result).toMatch(/1[45]\/03\/2026/);
  });
});

describe('formatDateTime', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  it('returns a dash for null/undefined', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
  });

  it('includes time information', () => {
    const result = formatDateTime('2026-03-15T12:34:56Z');
    // Output should contain at least one digit pair separated by a colon
    expect(result).toMatch(/\d+:\d+/);
  });
});

describe('formatTime', () => {
  beforeEach(() => { i18n.changeLanguage('en'); });

  it('returns a dash for null/invalid and HH:MM:SS in the browser local zone for a UTC instant', () => {
    expect(formatTime(null)).toBe('—');
    expect(formatTime('nope')).toBe('—');
    const d = new Date('2026-07-02T18:51:30Z');
    const expected = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    expect(formatTime('2026-07-02T18:51:30Z')).toBe(expected);
    expect(formatTime('2026-07-02T18:51:30Z')).toMatch(/\d{2}:\d{2}:\d{2}/);
  });
});

describe('formatAgo (certificates top refonte lot 2)', () => {
  const now = new Date('2026-10-14T12:00:00Z');
  it('the largest unit that fits, in the interface language; nothing → a dash', async () => {
    await i18n.changeLanguage('en');
    expect([formatAgo('2026-10-14T11:59:30Z', now), formatAgo('2026-10-14T11:45:00Z', now), formatAgo('2026-10-14T09:00:00Z', now), formatAgo('2026-10-12T12:00:00Z', now)])
      .toEqual(['30 seconds ago', '15 minutes ago', '3 hours ago', '2 days ago']);
    await i18n.changeLanguage('fr');
    expect(formatAgo('2026-10-14T09:00:00Z', now)).toBe('il y a 3 heures');
    expect([formatAgo(null, now), formatAgo('not a date', now)].every((v) => v === formatDateTime(null))).toBe(true);
  });
});
