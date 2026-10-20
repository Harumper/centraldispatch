// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot B — the posture badge stands alone (no legend): a clear hop that provably stays inside reads « clear (internal) »
 * in a neutral tone; the danger red stays for a real exposure; « probed » only where the probe can judge (https).
 * The Transit's own look (STATE_LOOK: its edges and legend) is unchanged.
 */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PostureBadge from './PostureBadge';
import { STATE_LOOK } from '../domains/transit/transitStyles';
import type { PostureEntry, ServicePosture } from '../../lib/servicePosture';

const entry = (over: Partial<PostureEntry>): PostureEntry => ({ domainId: 'd', domainName: 'example.net', target: '10.0.0.5:80', routeType: 'HTTP', state: 'clear', wafBypassed: false, ...over });
const posture = (e: PostureEntry): ServicePosture => ({ head: e.state!, weakest: e, entries: [e], wafBypassed: false });
const badge = (p: ServicePosture) => { render(<MemoryRouter><PostureBadge posture={p} /></MemoryRouter>); return screen.getByTestId('posture-badge'); };

describe('PostureBadge — an honest clear', () => {
  it('internal clear (HTTP to a private LAN host): neutral, « clear text (internal) », never the danger red', () => {
    const b = badge(posture(entry({ clear: 'internal', location: 'lan' })));
    expect(b).toHaveClass('badge-neutral');
    expect(b.className).not.toMatch(/danger/);
    expect(b).toHaveTextContent('clear text (internal)');
  });
  it('exposed clear (raw TCP from the Internet): the danger red, as before', () => {
    const b = badge(posture(entry({ routeType: 'TCP', clear: 'exposed', notes: ['rawTcp'] })));
    expect(b).toHaveClass('bg-danger-bg', 'text-danger');
    expect(b).not.toHaveTextContent('internal');
  });
  it('« probed » only where the probe judges: never on a plain-HTTP hop (even probed recently), kept on a measured https hop', () => {
    const now = new Date().toISOString();
    const http = badge(posture(entry({ clear: 'internal', measuredAt: now })));
    expect(http).not.toHaveTextContent('probed');
    expect(http.dataset.measured).toBeUndefined();
    expect(http.title).not.toMatch(/probed on/i);
  });
  it('a measured https hop still says « probed »', () => {
    const b = badge(posture(entry({ state: 'verified', target: 'app.example.net:443', measuredAt: new Date().toISOString() })));
    expect(b).toHaveTextContent('probed');
  });
  it('the Transit look is untouched: STATE_LOOK.clear is still the danger red (its legend explains it)', () => {
    expect(STATE_LOOK.clear.cls).toContain('bg-danger-bg');
  });
});
