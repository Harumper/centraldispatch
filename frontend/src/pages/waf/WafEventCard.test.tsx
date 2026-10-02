// SPDX-License-Identifier: AGPL-3.0-or-later
/** B2 — a WAF event is dated in the browser's local time from the UTC instant, never as the raw container-clock text. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import WafEventCard from './WafEventCard';
import type { WafEvent } from './wafLogParser';
import { formatDateTime } from '../../utils/formatDate';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const base: WafEvent = { denied: true, rules: [], raw: '', clientIp: '203.0.113.7', method: 'GET', uri: '/login' };

describe('WafEventCard timestamp', () => {
  it('renders the UTC instant converted to local time (tooltip keeps the UTC ISO), not the raw ModSecurity text', () => {
    render(<WafEventCard event={{ ...base, timestamp: 'Sat Sep 26 07:13:27 2026', timestampIso: '2026-09-26T07:13:27.000Z' }} />);
    const expected = formatDateTime('2026-09-26T07:13:27.000Z');
    const el = screen.getByText(expected);
    expect(el).toHaveAttribute('title', '2026-09-26T07:13:27.000Z (UTC)');
    expect(screen.queryByText('Sat Sep 26 07:13:27 2026')).toBeNull();
    // Local rendering: equals what the browser zone gives for that instant
    expect(expected).toBe(new Date('2026-09-26T07:13:27.000Z').toLocaleString('en-US'));
  });

  it('falls back to the raw text when no instant could be derived', () => {
    render(<WafEventCard event={{ ...base, timestamp: 'now' }} />);
    expect(screen.getByText('now')).toBeInTheDocument();
  });
});
