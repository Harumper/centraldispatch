// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Level-1 card colouring — renders the four real card components (domain and
 * instance, grid AND list) with list-payload fixtures and checks the stripe,
 * the status dot and the status badge. No API, no i18n runtime: `t` returns
 * the English fallback, exactly what the UI shows before translations load.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DomainGridItem from './domains/DomainGridItem';
import DomainListItem from './domains/DomainListItem';
import InstanceGridItem from './containers/InstanceGridItem';
import InstanceListItem from './containers/InstanceListItem';
import type { DomainWithCounts } from './domains/types';
import type { TraefikInstance } from '../types/models';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const domain = (over: Partial<DomainWithCounts> = {}): DomainWithCounts => ({
  id: 'd1', name: 'example.com', syncStatus: 'OK', certificateType: 'LETSENCRYPT',
  traefik: { id: 't1', name: 'master', role: 'MASTER' }, _count: { routes: 2, records: 4 },
  dynHost: null, ...over,
} as DomainWithCounts);

const instance = (over: Partial<TraefikInstance> = {}): TraefikInstance => ({
  id: 'i1', name: 'alpha', role: 'DISPATCHER', status: 'RUNNING', configDirty: false,
  containerName: 'traefik-alpha', httpPort: 80, httpsPort: 443, domains: [], ...over,
} as TraefikInstance);

function card(el: React.ReactElement): HTMLElement {
  const { container } = render(<MemoryRouter>{el}</MemoryRouter>);
  return container.firstElementChild as HTMLElement;
}

/** The status dot is the absolutely-positioned span inside the icon box. */
function dot(root: HTMLElement): string {
  return root.querySelector('span.absolute.rounded-full')?.className ?? '';
}

function badge(root: HTMLElement, label: string): string {
  return Array.from(root.querySelectorAll('span')).find(s => s.textContent?.trim() === label)?.className ?? '';
}

describe('domain cards (grid + list)', () => {
  it.each([
    ['grid', (d: DomainWithCounts) => <DomainGridItem domain={d} />],
    ['list', (d: DomainWithCounts) => <DomainListItem domain={d} />],
  ])('%s: SYNC_FAILED → red stripe, red dot, sync badge kept', (_view, make) => {
    const root = card(make(domain({ syncStatus: 'SYNC_FAILED' })));
    expect(root.className).toContain('!border-l-danger');
    expect(dot(root)).toContain('bg-danger');
    expect(badge(root, 'Sync failed')).toContain('badge-danger');
    expect(root.getAttribute('title')).toBe('DNS sync failed');
  });

  it.each([
    ['grid', (d: DomainWithCounts) => <DomainGridItem domain={d} />],
    ['list', (d: DomainWithCounts) => <DomainListItem domain={d} />],
  ])('%s: DynHost error → yellow; no routes → gray; healthy → green', (_view, make) => {
    const yellow = card(make(domain({ dynHost: { id: 'dh', enabled: true, lastIp: '1.2.3.4', lastError: 'OVH 403' } as never })));
    expect(yellow.className).toContain('!border-l-warning');
    expect(dot(yellow)).toContain('bg-warning');
    expect(yellow.getAttribute('title')).toBe('DynHost update failed');

    const gray = card(make(domain({ _count: { routes: 0, records: 0 } })));
    expect(gray.className).toContain('!border-l-border-secondary');
    expect(dot(gray)).toContain('bg-content-secondary');

    const green = card(make(domain()));
    expect(green.className).toContain('!border-l-success');
    expect(dot(green)).toContain('bg-success');
    expect(green.getAttribute('title')).toBeNull();
    // Maison TLS: the TLS (grid) / LE (list) badge takes the certificate lock's tone (certLockTone, the TLS home's truth):
    // never checked → neutral, served OK → green, expiring → amber, default certificate → red.
    expect(badge(green, 'TLS') || badge(green, 'LE')).toContain('badge-neutral');
    for (const [status, cls] of [['OK', 'badge-success'], ['EXPIRING', 'badge-warning'], ['DEFAULT_CERT', 'badge-danger']] as const) {
      const c = card(make(domain({ certCheckStatus: status } as never)));
      expect(badge(c, 'TLS') || badge(c, 'LE')).toContain(cls);
    }
  });
});

describe('instance cards (grid + list)', () => {
  const views = [
    ['grid', (i: TraefikInstance) => <InstanceGridItem instance={i} />],
    ['list', (i: TraefikInstance) => <InstanceListItem instance={i} />],
  ] as const;

  it.each(views)('%s: ERROR → red stripe and red status badge', (_view, make) => {
    const root = card(make(instance({ status: 'ERROR' })));
    expect(root.className).toContain('!border-l-danger');
    expect(dot(root)).toContain('bg-danger');
    expect(badge(root, 'ERROR')).toContain('badge-danger');
    expect(root.getAttribute('title')).toBe('Container is down');
  });

  it.each(views)('%s: PENDING and STOPPED → gray, never red', (_view, make) => {
    for (const status of ['PENDING', 'STOPPED'] as const) {
      const root = card(make(instance({ status })));
      expect(root.className).toContain('!border-l-border-secondary');
      expect(root.className).not.toContain('red');
      expect(dot(root)).toContain('bg-content-secondary');
      expect(badge(root, status)).toContain('badge-neutral');
      expect(badge(root, status)).not.toContain('red');
    }
  });

  it.each(views)('%s: RUNNING + configDirty → yellow; RUNNING clean → green, role badge kept', (_view, make) => {
    const yellow = card(make(instance({ configDirty: true })));
    expect(yellow.className).toContain('!border-l-warning');
    expect(yellow.getAttribute('title')).toBe('Configuration not applied yet');

    const green = card(make(instance()));
    expect(green.className).toContain('!border-l-success');
    expect(dot(green)).toContain('bg-success');
    expect(badge(green, 'RUNNING')).toContain('badge-success');
    expect(badge(green, 'DISPATCHER')).toContain('badge-cat-blue');
  });
});
